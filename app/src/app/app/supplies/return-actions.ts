"use server";

import { revalidatePath } from "next/cache";
import { denied, getContext } from "@/lib/context";
import { canReport, cleanReturn, reasonLabel } from "@/lib/hairvana/delivery";
import { orderEvent } from "@/lib/hairvana/server";
import { configuredSender } from "@/lib/notify/provider";
import { createAdminClient } from "@/lib/supabase/admin";

const PHOTO: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic" };

/** A salon reports a problem with a supply order (damaged, wrong, missing…), which opens a return for HQ. */
export async function reportProblem(form: FormData): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const ctx = await getContext();
  const no = denied(ctx, "inventory.order");
  if (no) return no;
  const orderId = String(form.get("orderId") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) return { ok: false, error: "Order not found." };
  const db = createAdminClient();
  const { data: o } = await db.from("hv_orders").select("id,number,status,delivered_at,shipped_at,business_id,hv_order_lines(id,qty)").eq("id", orderId).eq("business_id", ctx.business.id).eq("channel", "supply").maybeSingle();
  if (!o) return { ok: false, error: "Order not found." };
  if (!canReport(o)) return { ok: false, error: "This order can't be reported anymore (it's been more than 30 days). Open a help ticket instead." };
  const { data: prior } = await db.from("hv_return_lines").select("order_line_id,qty,hv_returns!inner(order_id,status)").eq("hv_returns.order_id", orderId).neq("hv_returns.status", "rejected");
  const used = new Map<string, number>();
  for (const p of prior ?? []) used.set(p.order_line_id as string, (used.get(p.order_line_id as string) ?? 0) + (p.qty as number));
  let lines: { orderLineId: string; qty: number }[] = [];
  try { lines = JSON.parse(String(form.get("lines") ?? "[]")); } catch { /* checked below */ }
  const r = cleanReturn({ reason: form.get("reason"), lines: Array.isArray(lines) ? lines : [], note: form.get("note") }, (o.hv_order_lines as { id: string; qty: number }[]).map((l) => ({ id: l.id, qty: l.qty, alreadyReturned: used.get(l.id) ?? 0 })));
  if (!r.ok) return r;
  let photo: string | null = null;
  const file = form.get("photo");
  if (file instanceof File && file.size) {
    if (!PHOTO[file.type]) return { ok: false, error: "Use a JPG, PNG or HEIC photo." };
    if (file.size > 10 * 1024 * 1024) return { ok: false, error: "That photo is over 10 MB." };
    photo = `returns/${ctx.business.id}/${crypto.randomUUID()}.${PHOTO[file.type]}`;
    const { error } = await db.storage.from("hairvana-private").upload(photo, file, { contentType: file.type });
    if (error) return { ok: false, error: "Couldn't upload the photo. Try again." };
  }
  const { data: ret, error } = await db.from("hv_returns").insert({ order_id: o.id, business_id: ctx.business.id, reason: r.value.reason, send_back: r.value.send_back, salon_note: r.value.salon_note, photo_path: photo, requested_by: ctx.staff.display_name, requested_email: ctx.user.email ?? null }).select("id,number").single();
  if (error || !ret) return { ok: false, error: "Couldn't send it. Try again." };
  await db.from("hv_return_lines").insert(r.value.lines.map((l) => ({ ...l, return_id: ret.id })));
  await orderEvent(db, o.id, "return_requested", `Problem reported (return #${ret.number}): ${reasonLabel(r.value.reason)}.`, ctx.staff.display_name);
  const send = configuredSender().email;
  if (send) {
    const { data: people } = await db.from("hq_staff").select("email").eq("active", true).overlaps("roles", ["orders", "owner"]);
    for (const p of people ?? []) {
      try { await send(p.email as string, `Return #${ret.number} from ${ctx.business.name}: ${reasonLabel(r.value.reason)}`, `${ctx.business.name} reported a problem with order #${o.number}.\n\n${r.value.salon_note}\n\nReview it in HQ: ${process.env.HQ_URL ?? "https://hq.chairvana.app"}/hq/returns/${ret.id}`, { fromName: "Chairvana HQ" }); } catch { /* it's in the queue */ }
    }
  }
  revalidatePath(`/app/supplies/orders/${o.id}`);
  return { ok: true, id: ret.id };
}
