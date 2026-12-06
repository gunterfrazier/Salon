"use server";

import { revalidatePath } from "next/cache";
import { audit, hqActor, type HqStaff } from "@/lib/hq/auth";
import { hasRole } from "@/lib/hq/roles";
import { moveOrder, tellSalonAboutOrder } from "@/lib/hairvana/order-flow";
import { orderEvent } from "@/lib/hairvana/server";
import { createAdminClient } from "@/lib/supabase/admin";

type Result = { ok: true } | { ok: false; error: string };
const NOPE = { ok: false as const, error: "Your role doesn't include delivery." };
const UUID = /^[0-9a-f-]{36}$/i;

/** Drivers may only touch orders on their own routes; dispatch can touch any delivery order. */
async function deliveryOrder(me: HqStaff, id: string) {
  if (!UUID.test(id)) return null;
  const db = createAdminClient();
  const { data: o } = await db.from("hv_orders").select("id,number,status,fulfillment,business_id,placed_by_email").eq("id", id).maybeSingle();
  if (!o || o.fulfillment !== "delivery") return null;
  if (hasRole(me.roles, ["orders", "warehouse"])) return o;
  const { data: a } = await db.from("hv_accounts").select("hv_routes(driver_id)").eq("business_id", o.business_id).maybeSingle();
  return (a?.hv_routes as unknown as { driver_id: string | null } | null)?.driver_id === me.id ? o : null;
}

export async function startRun(orderIds: string[]): Promise<{ ok: true; moved: number } | { ok: false; error: string }> {
  const me = await hqActor(["driver", "orders", "warehouse"]);
  if (!me) return NOPE;
  const db = createAdminClient();
  let moved = 0;
  for (const id of orderIds.slice(0, 100)) {
    const o = await deliveryOrder(me, id);
    if (o?.status !== "processing") continue;
    if ((await moveOrder(db, id, "shipped", me.name, { note: "Out for delivery." })).ok) moved++;
  }
  await audit(me, "delivery.start_run", null, { moved });
  revalidatePath("/hq/delivery");
  return { ok: true, moved };
}

const PHOTO: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic" };

/** Proof of delivery: who took it, a photo and/or a signature. */
export async function deliverStop(form: FormData): Promise<Result> {
  const me = await hqActor(["driver", "orders", "warehouse"]);
  if (!me) return NOPE;
  const id = String(form.get("orderId") ?? "");
  const o = await deliveryOrder(me, id);
  if (!o) return { ok: false, error: "This isn't a delivery on your route." };
  const to = String(form.get("receivedBy") ?? "").trim().slice(0, 80);
  if (!to) return { ok: false, error: "Who took the delivery? Enter their name, or \"Left at door\"." };
  const db = createAdminClient();
  let photo: string | null = null;
  let signature: string | null = null;
  const file = form.get("photo");
  if (file instanceof File && file.size) {
    if (!PHOTO[file.type] || file.size > 10 * 1024 * 1024) return { ok: false, error: "Use a photo under 10 MB." };
    photo = `delivery/${id}/photo.${PHOTO[file.type]}`;
    const { error } = await db.storage.from("hairvana-private").upload(photo, file, { contentType: file.type, upsert: true });
    if (error) return { ok: false, error: "Couldn't upload the photo. Try again." };
  }
  const sig = String(form.get("signature") ?? "");
  if (sig.startsWith("data:image/png;base64,")) {
    const bytes = Buffer.from(sig.slice(22), "base64");
    if (bytes.length > 500_000) return { ok: false, error: "The signature is too large." };
    signature = `delivery/${id}/signature.png`;
    const { error } = await db.storage.from("hairvana-private").upload(signature, bytes, { contentType: "image/png", upsert: true });
    if (error) return { ok: false, error: "Couldn't save the signature. Try again." };
  }
  const note = String(form.get("note") ?? "").trim().slice(0, 300);
  const r = await moveOrder(db, id, "delivered", me.name, { delivered: { to, photo, signature } });
  if (!r.ok) return r;
  if (note) await db.from("hv_orders").update({ delivery_note: note }).eq("id", id);
  await audit(me, "delivery.delivered", { type: "hv_order", id }, { to });
  revalidatePath("/hq/delivery");
  return { ok: true };
}

/** Couldn't deliver: the order rolls to the route's next run, and the salon is told why. */
export async function missStop(id: string, why: string): Promise<Result> {
  const me = await hqActor(["driver", "orders", "warehouse"]);
  if (!me) return NOPE;
  const o = await deliveryOrder(me, id);
  if (!o || !["processing", "shipped"].includes(o.status)) return { ok: false, error: "This delivery isn't open." };
  const note = why.trim().slice(0, 300);
  if (!note) return { ok: false, error: "Say why (closed, no one there…)." };
  const db = createAdminClient();
  await db.from("hv_orders").update({ delivery_note: note, updated_at: new Date().toISOString() }).eq("id", id);
  await orderEvent(db, id, "delivery_missed", `Couldn't deliver: ${note}`, me.name);
  await tellSalonAboutOrder(o, "we missed you", `We couldn't deliver your order today (${note}). It goes out on our next run, or call us to arrange another time.`);
  await audit(me, "delivery.missed", { type: "hv_order", id }, { note });
  revalidatePath("/hq/delivery");
  return { ok: true };
}

const DAYS = (raw: unknown) => [...new Set((Array.isArray(raw) ? raw : []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();

export async function saveRoute(input: { id?: string; name: string; weekdays: number[]; driverId: string | null; cutoff: string; active: boolean }): Promise<Result> {
  const me = await hqActor(["orders"]);
  if (!me) return NOPE;
  const name = String(input.name ?? "").trim().slice(0, 60);
  if (!name) return { ok: false, error: "Name the route." };
  const weekdays = DAYS(input.weekdays);
  if (!weekdays.length) return { ok: false, error: "Pick the days it runs." };
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(input.cutoff)) return { ok: false, error: "Set the order cut-off time." };
  const row = { name, weekdays, driver_id: input.driverId && UUID.test(input.driverId) ? input.driverId : null, cutoff: input.cutoff, active: input.active !== false };
  const db = createAdminClient();
  const { error } = input.id && UUID.test(input.id) ? await db.from("hv_routes").update(row).eq("id", input.id) : await db.from("hv_routes").insert(row);
  if (error) return { ok: false, error: error.code === "23505" ? "There's already a route with that name." : "Couldn't save." };
  await audit(me, "delivery.route", null, { name });
  revalidatePath("/hq/delivery/routes");
  return { ok: true };
}

/** Puts a salon on a route (or takes it off), with an optional fixed stop number. */
export async function setSalonRoute(businessId: string, routeId: string | null, stop: number): Promise<Result> {
  const me = await hqActor(["orders"]);
  if (!me) return NOPE;
  if (!UUID.test(businessId) || (routeId && !UUID.test(routeId))) return { ok: false, error: "Not found." };
  const db = createAdminClient();
  const { error } = await db.from("hv_accounts").upsert({ business_id: businessId, route_id: routeId, route_stop: Math.max(0, Math.min(99, Math.round(stop) || 0)), updated_at: new Date().toISOString() }, { onConflict: "business_id" });
  if (error) return { ok: false, error: "Couldn't save." };
  await audit(me, "delivery.salon_route", { type: "business", id: businessId }, { routeId, stop });
  revalidatePath("/hq/delivery/routes");
  return { ok: true };
}
