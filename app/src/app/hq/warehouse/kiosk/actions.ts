"use server";

import { revalidatePath } from "next/cache";
import { audit, hqActor } from "@/lib/hq/auth";
import { newPairCode } from "@/lib/hairvana/kiosk";
import { tellSalonAboutOrder } from "@/lib/hairvana/order-flow";
import { orderEvent } from "@/lib/hairvana/server";
import { createAdminClient } from "@/lib/supabase/admin";

type Result = { ok: true; note?: string } | { ok: false; error: string };
const NOPE = { ok: false as const, error: "Your role doesn't include the warehouse." };
const UUID = /^[0-9a-f-]{36}$/i;

export async function addKiosk(name: string): Promise<{ ok: true; code: string } | { ok: false; error: string }> {
  const me = await hqActor(["warehouse", "orders"]);
  if (!me) return NOPE;
  const n = name.trim().slice(0, 60);
  if (!n) return { ok: false, error: "Name the kiosk (e.g. Front counter)." };
  try {
    const code = await newPairCode(createAdminClient(), n, me.name);
    await audit(me, "kiosk.add", null, { name: n });
    revalidatePath("/hq/warehouse/kiosk");
    return { ok: true, code };
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : "Couldn't add it." }; }
}

export async function revokeKiosk(id: string): Promise<Result> {
  const me = await hqActor(["warehouse", "orders"]);
  if (!me) return NOPE;
  if (!UUID.test(id)) return { ok: false, error: "Not found." };
  await createAdminClient().from("hv_kiosks").update({ revoked_at: new Date().toISOString(), key_hash: null, pair_code_hash: null }).eq("id", id);
  await audit(me, "kiosk.revoke", { type: "hv_kiosk", id }, {});
  revalidatePath("/hq/warehouse/kiosk");
  return { ok: true };
}

export async function saveLocker(input: { id?: string; label: string; size: string; active: boolean }): Promise<Result> {
  const me = await hqActor(["warehouse", "orders"]);
  if (!me) return NOPE;
  const label = input.label.trim().toUpperCase().slice(0, 12);
  if (!label) return { ok: false, error: "Give the locker a label (e.g. A1)." };
  const row = { label, size: ["small", "medium", "large"].includes(input.size) ? input.size : "medium", active: input.active !== false };
  const db = createAdminClient();
  const { error } = input.id && UUID.test(input.id) ? await db.from("hv_lockers").update(row).eq("id", input.id) : await db.from("hv_lockers").insert(row);
  if (error) return { ok: false, error: error.code === "23505" ? "There's already a locker with that label." : "Couldn't save." };
  revalidatePath("/hq/warehouse/kiosk");
  return { ok: true };
}

/** Puts a ready order in a locker (or takes it out) and tells the salon where it is. */
export async function putInLocker(orderId: string, lockerId: string | null): Promise<Result> {
  const me = await hqActor(["warehouse", "orders"]);
  if (!me) return NOPE;
  if (!UUID.test(orderId) || (lockerId && !UUID.test(lockerId))) return { ok: false, error: "Not found." };
  const db = createAdminClient();
  const { data: o } = await db.from("hv_orders").select("id,number,status,pickup_code,placed_by_email,channel").eq("id", orderId).maybeSingle();
  if (!o || o.status !== "ready_for_pickup") return { ok: false, error: "Only orders ready for pickup go in a locker." };
  let label = "";
  if (lockerId) {
    const { data: l } = await db.from("hv_lockers").select("label,active").eq("id", lockerId).maybeSingle();
    if (!l?.active) return { ok: false, error: "That locker isn't in use." };
    label = l.label as string;
  }
  const { error } = await db.from("hv_orders").update({ locker_id: lockerId, updated_at: new Date().toISOString() }).eq("id", orderId);
  if (error) return { ok: false, error: error.code === "23505" ? "Another order is already in that locker." : "Couldn't save." };
  await orderEvent(db, orderId, "locker", lockerId ? `Put in locker ${label}.` : "Taken out of the locker.", me.name);
  if (lockerId) await tellSalonAboutOrder(o, `in locker ${label}`, `Your order is in locker ${label} at Hairvana.${o.pickup_code ? `\n\nPickup code: ${o.pickup_code}\nEnter it at the kiosk to pick up.` : ""}`);
  await audit(me, "order.locker", { type: "hv_order", id: orderId }, { label });
  revalidatePath(`/hq/orders/${orderId}`);
  return { ok: true };
}
