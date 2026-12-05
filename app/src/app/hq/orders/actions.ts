"use server";

import { revalidatePath } from "next/cache";
import { audit, hqActor } from "@/lib/hq/auth";
import { money } from "@/lib/hairvana/catalog";
import { cleanAddress, nextSteps, orderStatus } from "@/lib/hairvana/orders";
import { orderEvent } from "@/lib/hairvana/server";
import { configuredSender } from "@/lib/notify/provider";
import { createAdminClient } from "@/lib/supabase/admin";

type Result = { ok: true } | { ok: false; error: string };
const NOPE = { ok: false as const, error: "Your role doesn't include orders." };
const SITE = () => process.env.SITE_URL ?? "https://chairvana.app";

async function tellSalon(order: { id: string; number: number; placed_by_email: string | null }, subject: string, body: string) {
  const send = configuredSender().email;
  if (!send || !order.placed_by_email) return;
  try { await send(order.placed_by_email, `Hairvana order #${order.number}: ${subject}`, `${body}\n\nSee your order: ${SITE()}/app/supplies/orders/${order.id}`, { fromName: "Hairvana" }); } catch { /* status still changes */ }
}

/** Moves an order to its next step (with carrier and tracking when it ships). */
export async function advanceOrder(id: string, to: string, extra: { carrier?: string; tracking?: string; note?: string } = {}): Promise<Result> {
  const me = await hqActor(["orders", "warehouse"]);
  if (!me) return NOPE;
  const db = createAdminClient();
  const { data: o } = await db.from("hv_orders").select("id,number,status,fulfillment,placed_by_email,payment_status,payment_method").eq("id", id).maybeSingle();
  if (!o) return { ok: false, error: "Order not found." };
  if (!nextSteps(o.status, o.fulfillment).includes(to as never)) return { ok: false, error: `It can't go from ${orderStatus(o.status).hq.toLowerCase()} to ${orderStatus(to).hq.toLowerCase()}.` };
  if (to === "cancelled" && o.payment_status === "paid") return { ok: false, error: "This order was paid online. Refund it in Stripe first, then mark it refunded." };
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { status: to, updated_at: now };
  if (to === "shipped") { patch.shipped_at = now; patch.carrier = (extra.carrier ?? "").trim().slice(0, 20); patch.tracking = (extra.tracking ?? "").trim().replace(/\s/g, "").slice(0, 60); }
  if (to === "delivered") patch.delivered_at = now;
  if (to === "cancelled") patch.cancelled_at = now;
  const { data: moved } = await db.from("hv_orders").update(patch).eq("id", id).eq("status", o.status).select("id");
  if (!moved?.length) return { ok: false, error: "Someone else just changed this order. Reload it." };
  // The stock leaves the warehouse when the order goes out (oldest-expiring lots first).
  let shortNote = "";
  if (["shipped", "ready_for_pickup", "delivered"].includes(to)) {
    const { data: short } = await db.rpc("hv_take_order_stock", { p_order: id, p_by: me.name });
    const list = (short ?? []) as { sku: string; short: number }[];
    if (list.length) shortNote = ` Warehouse stock was short: ${list.map((x) => `${x.sku} by ${x.short}`).join(", ")}. Fix the counts under Warehouse.`;
  }
  const label = orderStatus(to).hq;
  await orderEvent(db, id, to, extra.note?.trim() || (to === "shipped" && patch.tracking ? `Shipped${patch.carrier ? ` by ${String(patch.carrier).toUpperCase()}` : ""}, tracking ${patch.tracking}.` : `${label}.`), me.name);
  if (shortNote) await orderEvent(db, id, "stock_short", shortNote.trim(), me.name);
  await audit(me, "order.status", { type: "hv_order", id }, { to });
  if (to === "shipped") await tellSalon(o, "on the way", `Your order shipped${patch.tracking ? `. Tracking: ${patch.carrier ? `${String(patch.carrier).toUpperCase()} ` : ""}${patch.tracking}` : "."}`);
  if (to === "ready_for_pickup") await tellSalon(o, "ready for pickup", "Your order is packed and ready to pick up.");
  if (to === "delivered") await tellSalon(o, "delivered", "Your order was delivered. Tap \"It arrived\" on the order to add it to your inventory.");
  if (to === "cancelled") await tellSalon(o, "cancelled", `Your order was cancelled.${extra.note ? ` ${extra.note}` : ""}`);
  revalidatePath(`/hq/orders/${id}`);
  revalidatePath("/hq/orders");
  return { ok: true };
}

/** Records payment for an order on account (check, ACH or card taken by phone), or a refund. */
export async function setOrderPayment(id: string, status: "paid" | "refunded", note: string): Promise<Result> {
  const me = await hqActor(["orders", "finance"]);
  if (!me) return NOPE;
  const db = createAdminClient();
  const now = new Date().toISOString();
  const { error } = await db.from("hv_orders").update({ payment_status: status, paid_at: status === "paid" ? now : undefined, updated_at: now }).eq("id", id);
  if (error) return { ok: false, error: "Couldn't save." };
  await orderEvent(db, id, status, note.trim().slice(0, 300) || (status === "paid" ? "Payment received." : "Refunded."), me.name);
  await audit(me, `order.${status}`, { type: "hv_order", id }, { note });
  revalidatePath(`/hq/orders/${id}`);
  return { ok: true };
}

export async function saveOrderNote(id: string, note: string): Promise<Result> {
  const me = await hqActor(["orders", "warehouse", "finance"]);
  if (!me) return NOPE;
  await createAdminClient().from("hv_orders").update({ hq_note: note.trim().slice(0, 2000), updated_at: new Date().toISOString() }).eq("id", id);
  revalidatePath(`/hq/orders/${id}`);
  return { ok: true };
}

export async function saveSupplySettings(v: { freeShipOver: string; flatShip: string; delivery: string; pickupAddress: string; pickupHours: string; orderEmail: string; shipFrom?: Record<string, string>; boxOz?: string }): Promise<Result> {
  const me = await hqActor(["orders", "finance"]);
  if (!me) return NOPE;
  const a = money(v.freeShipOver), b = money(v.flatShip), c = money(v.delivery);
  if (a === "invalid" || b === "invalid" || c === "invalid") return { ok: false, error: "Check the dollar amounts." };
  const from = v.shipFrom && v.shipFrom.line1 ? cleanAddress(v.shipFrom) : null;
  if (v.shipFrom?.line1 && !from) return { ok: false, error: "Check the ship-from address (street, city, 2-letter state, ZIP)." };
  const box = Math.round(Number(v.boxOz ?? 8));
  const row = { ship_from: from ? { ...from, phone: (v.shipFrom?.phone ?? "").trim().slice(0, 20) } : null, box_oz: Number.isFinite(box) && box >= 0 ? box : 8, free_ship_over_cents: a ?? 0, flat_ship_cents: b ?? 0, delivery_cents: c ?? 0, pickup_address: v.pickupAddress.trim().slice(0, 300), pickup_hours: v.pickupHours.trim().slice(0, 200), order_email: v.orderEmail.trim().slice(0, 200), updated_at: new Date().toISOString() };
  await createAdminClient().from("hv_settings").upsert({ id: true, ...row });
  await audit(me, "orders.settings", null, row);
  revalidatePath("/hq/orders/settings");
  return { ok: true };
}

/** A salon's supply account: terms, credit limit, tax rate, hold and local delivery. */
export async function saveSupplyAccount(businessId: string, v: { terms: string; creditLimit: string; taxRate: string; onHold: boolean; holdNote: string; localDelivery: boolean }): Promise<Result> {
  const me = await hqActor(["finance", "orders"]);
  if (!me) return NOPE;
  const credit = money(v.creditLimit);
  const tax = Number(v.taxRate || 0);
  if (credit === "invalid") return { ok: false, error: "Check the credit limit." };
  if (!Number.isFinite(tax) || tax < 0 || tax > 15) return { ok: false, error: "The tax rate should be 0 to 15%." };
  const row = { business_id: businessId, terms: ["net15", "net30"].includes(v.terms) ? v.terms : "none", credit_limit_cents: credit ?? 0, tax_rate_bp: Math.round(tax * 100), on_hold: v.onHold, hold_note: v.holdNote.trim().slice(0, 300), local_delivery: v.localDelivery, updated_at: new Date().toISOString() };
  const { error } = await createAdminClient().from("hv_accounts").upsert(row, { onConflict: "business_id" });
  if (error) return { ok: false, error: "Couldn't save." };
  await audit(me, "supply.account", { type: "business", id: businessId }, row);
  revalidatePath(`/hq/salons/${businessId}`);
  return { ok: true };
}

export async function reviewCert(id: string, status: "approved" | "rejected", note: string, expiresOn: string): Promise<Result> {
  const me = await hqActor(["finance", "orders"]);
  if (!me) return NOPE;
  const db = createAdminClient();
  const exp = /^\d{4}-\d{2}-\d{2}$/.test(expiresOn) ? expiresOn : null;
  const { data } = await db.from("hv_tax_certs").update({ status, note: note.trim().slice(0, 300), expires_on: exp, reviewed_by: me.id, reviewed_at: new Date().toISOString() }).eq("id", id).select("business_id").single();
  if (!data) return { ok: false, error: "Certificate not found." };
  await audit(me, `resale_cert.${status}`, { type: "business", id: data.business_id as string }, { cert: id });
  revalidatePath(`/hq/salons/${data.business_id}`);
  return { ok: true };
}

/** A short-lived link to view a private resale certificate. */
export async function certLink(id: string): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const me = await hqActor(["finance", "orders"]);
  if (!me) return NOPE;
  const db = createAdminClient();
  const { data } = await db.from("hv_tax_certs").select("path,business_id").eq("id", id).maybeSingle();
  if (!data) return { ok: false, error: "Not found." };
  const { data: s } = await db.storage.from("hairvana-private").createSignedUrl(data.path as string, 300);
  if (!s?.signedUrl) return { ok: false, error: "Couldn't open it." };
  await audit(me, "resale_cert.view", { type: "business", id: data.business_id as string }, { cert: id });
  return { ok: true, url: s.signedUrl };
}
