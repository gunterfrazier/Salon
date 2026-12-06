import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { configuredSender } from "../notify/provider";
import { nextSteps, orderStatus } from "./orders";
import { orderEvent } from "./server";
import { payableOn } from "./store";

const SITE = () => process.env.SITE_URL ?? "https://chairvana.app";
type Result = { ok: true } | { ok: false; error: string };

export async function tellSalonAboutOrder(order: { id: string; number: number; placed_by_email: string | null }, subject: string, body: string) {
  const send = configuredSender().email;
  if (!send || !order.placed_by_email) return;
  try { await send(order.placed_by_email, `Hairvana order #${order.number}: ${subject}`, `${body}\n\nSee your order: ${SITE()}/app/supplies/orders/${order.id}`, { fromName: "Hairvana" }); } catch { /* the change still stands */ }
}

/**
 * Moves an order to its next step: stock leaves the warehouse when it goes out,
 * vendors get their drop-ship links when packing starts, credit comes back if it's
 * cancelled, and the salon is told. Callers check who's allowed.
 */
export async function moveOrder(db: SupabaseClient, id: string, to: string, by: string, extra: { carrier?: string; tracking?: string; note?: string; delivered?: { to: string; photo?: string | null; signature?: string | null } } = {}): Promise<Result> {
  const { data: o } = await db.from("hv_orders").select("id,number,status,fulfillment,placed_by_email,payment_status,business_id,credit_cents,ship_to,channel,customer,store_code,shipped_at,businesses(name,slug)").eq("id", id).maybeSingle();
  if (!o) return { ok: false, error: "Order not found." };
  if (!nextSteps(o.status, o.fulfillment).includes(to as never)) return { ok: false, error: `It can't go from ${orderStatus(o.status).hq.toLowerCase()} to ${orderStatus(to).hq.toLowerCase()}.` };
  if (to === "cancelled" && o.payment_status === "paid") return { ok: false, error: "This order was paid online. Refund it in Stripe first, then mark it refunded." };
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { status: to, updated_at: now };
  if (to === "shipped") { patch.shipped_at = now; patch.carrier = (extra.carrier ?? "").trim().slice(0, 20); patch.tracking = (extra.tracking ?? "").trim().replace(/\s/g, "").slice(0, 60); }
  if (to === "delivered" && o.status === "ready_for_pickup") patch.picked_up_at = now;
  if (to === "delivered") { patch.delivered_at = now; if (extra.delivered) { patch.delivered_to = extra.delivered.to.slice(0, 80); patch.delivery_photo = extra.delivered.photo ?? null; patch.delivery_signature = extra.delivered.signature ?? null; } }
  if (to === "cancelled") patch.cancelled_at = now;
  // Store sales: the salon's share comes due 30 days after delivery.
  if (o.channel === "store" && (to === "shipped" || to === "delivered")) patch.payable_on = payableOn(to === "shipped" ? now : (o.shipped_at as string | null) ?? now, to === "delivered" ? now : null);
  const { data: moved } = await db.from("hv_orders").update(patch).eq("id", id).eq("status", o.status).select("id");
  if (!moved?.length) return { ok: false, error: "Someone else just changed this order. Reload it." };

  let shortNote = "";
  if (["shipped", "ready_for_pickup", "delivered"].includes(to)) {
    const { data: short } = await db.rpc("hv_take_order_stock", { p_order: id, p_by: by });
    const list = (short ?? []) as { sku: string; short: number }[];
    if (list.length) shortNote = `Warehouse stock was short: ${list.map((x) => `${x.sku} by ${x.short}`).join(", ")}. Fix the counts under Warehouse.`;
  }
  if (to === "processing") await sendVendorShipments(db, o as { id: string; number: number; ship_to: Record<string, string> | null });
  if (to === "cancelled") {
    if (o.credit_cents > 0) await db.from("hv_credits").insert({ business_id: o.business_id, change_cents: o.credit_cents, reason: `Order #${o.number} cancelled`, order_id: id, by_name: by });
    await db.from("hv_vendor_shipments").update({ status: "cancelled" }).eq("order_id", id).eq("status", "sent");
    const { revokePoints } = await import("./finance-server");
    await revokePoints(db, id, by);
  }
  const label = orderStatus(to).hq;
  const deliveredNote = to === "delivered" && extra.delivered?.to ? `Delivered, received by ${extra.delivered.to}.` : "";
  await orderEvent(db, id, to, extra.note?.trim() || deliveredNote || (to === "shipped" && patch.tracking ? `Shipped${patch.carrier ? ` by ${String(patch.carrier).toUpperCase()}` : ""}, tracking ${patch.tracking}.` : `${label}.`), by);
  if (shortNote) await orderEvent(db, id, "stock_short", shortNote, by);
  if (o.channel === "store") await tellClient(o as unknown as StoreOrder, to, patch);
  else {
    if (to === "shipped") await tellSalonAboutOrder(o, o.fulfillment === "delivery" ? "out for delivery" : "on the way", o.fulfillment === "delivery" ? "Your order is out for delivery today." : `Your order shipped${patch.tracking ? `. Tracking: ${patch.carrier ? `${String(patch.carrier).toUpperCase()} ` : ""}${patch.tracking}` : "."}`);
    if (to === "ready_for_pickup") {
      const { setPickupCode } = await import("./kiosk");
      const code = await setPickupCode(db, id);
      await tellSalonAboutOrder(o, "ready for pickup", `Your order is packed and ready to pick up.${code ? `\n\nPickup code: ${code}\nEnter it at the Hairvana kiosk or show it at the counter.` : ""}`);
    }
    if (to === "delivered") await tellSalonAboutOrder(o, "delivered", `Your order was delivered${extra.delivered?.to ? ` (received by ${extra.delivered.to})` : ""}. Tap "It arrived" on the order to add it to your inventory.`);
    if (to === "cancelled") await tellSalonAboutOrder(o, "cancelled", `Your order was cancelled.${extra.note ? ` ${extra.note}` : ""}${o.credit_cents ? " The credit you used is back on your account." : ""}`);
  }
  return { ok: true };
}

type StoreOrder = { id: string; number: number; store_code: string | null; customer: { name: string; email: string } | null; businesses: { name: string; slug: string | null } | null };

/** Store sales: the client hears from "<Salon> (shipped by Hairvana)", never about wholesale or the salon app. */
async function tellClient(o: StoreOrder, to: string, patch: Record<string, unknown>) {
  const send = configuredSender().email;
  const email = o.customer?.email;
  if (!send || !email) return;
  const salon = o.businesses?.name ?? "the salon";
  const ref = o.store_code ?? String(o.number);
  const body =
    to === "shipped" ? `Good news: your order from ${salon} is on its way${patch.tracking ? `.\n\nTracking: ${patch.carrier ? `${String(patch.carrier).toUpperCase()} ` : ""}${patch.tracking}` : "."}`
    : to === "delivered" ? `Your order from ${salon} was delivered. Enjoy!`
    : to === "cancelled" ? `Your order from ${salon} was cancelled. If you were charged, the refund goes back to your card.`
    : "";
  if (!body) return;
  try { await send(email, `Your ${salon} order ${ref}`, `${body}\n\nOrder ${ref}. Shipped by Hairvana for ${salon}. Questions? Contact ${salon}.`, { fromName: salon }); } catch { /* the change stands */ }
}

/** After a client pays: a receipt for the client, a heads-up for the salon and HQ. */
export async function announceStoreSale(db: SupabaseClient, orderId: string) {
  const send = configuredSender().email;
  if (!send) return;
  const { data: o } = await db.from("hv_orders").select("id,number,store_code,customer,subtotal_cents,shipping_cents,tax_cents,total_cents,share_cents,business_id,businesses(name),hv_order_lines(name,qty,line_cents)").eq("id", orderId).single();
  if (!o) return;
  const salon = (o.businesses as unknown as { name: string } | null)?.name ?? "the salon";
  const c = o.customer as { name: string; email: string } | null;
  const money = (n: number) => `$${(n / 100).toFixed(2)}`;
  const lines = (o.hv_order_lines as { name: string; qty: number; line_cents: number }[]).map((l) => `${l.qty} × ${l.name}  ${money(l.line_cents)}`).join("\n");
  if (c?.email) { try { await send(c.email, `Thanks for your order from ${salon} (${o.store_code})`, `Hi ${c.name.split(" ")[0]},\n\nThanks for your order! It ships from our partner Hairvana, usually within 2 business days, and we'll email you tracking.\n\n${lines}\nShipping ${money(o.shipping_cents)}\nTax ${money(o.tax_cents)}\nTotal ${money(o.total_cents)}\n\nOrder ${o.store_code}`, { fromName: salon }); } catch { /* receipt is also in Stripe */ } }
  const [{ data: owners }, { data: hq }] = await Promise.all([
    db.from("staff").select("email").eq("business_id", o.business_id).eq("role", "owner").eq("active", true),
    db.from("hq_staff").select("email").eq("active", true).overlaps("roles", ["orders", "owner"]),
  ]);
  for (const r of owners ?? []) { if (r.email) { try { await send(r.email as string, `New online sale: ${money(o.subtotal_cents)} of Hairvana products`, `${c?.name ?? "A client"} bought from your online shop:\n\n${lines}\n\nHairvana ships it and pays your share on your monthly statement, 30 days after delivery. See your sales: ${SITE()}/app/settings/store/hairvana`, { fromName: "Hairvana" }); } catch { /* fine */ } } }
  for (const r of hq ?? []) { try { await send(r.email as string, `New store order #${o.number} (${salon})`, `A client of ${salon} paid for order #${o.number}. Ship it to the client.\n\n${process.env.HQ_URL ?? "https://hq.chairvana.app"}/hq/orders/${o.id}`, { fromName: "Chairvana HQ" }); } catch { /* fine */ } }
}

export const vendorTokenHash = (t: string) => createHash("sha256").update(t).digest("hex");

/** Emails each drop-ship vendor a no-login link with their part of the order. */
export async function sendVendorShipments(db: SupabaseClient, o: { id: string; number: number; ship_to: Record<string, string> | null }) {
  const { data: lines } = await db.from("hv_order_lines").select("sku,name,qty,hv_variants(hv_products(fulfilled_by,hv_brands(vendor_id,hv_vendors(id,name,email,lead_days,drop_ships))))").eq("order_id", o.id);
  type V = { id: string; name: string; email: string; lead_days: number; drop_ships: boolean };
  const byVendor = new Map<string, { v: V; lines: { sku: string; name: string; qty: number }[] }>();
  for (const l of lines ?? []) {
    const p = (l.hv_variants as unknown as { hv_products: { fulfilled_by: string; hv_brands: { hv_vendors: V | null } | null } | null } | null)?.hv_products;
    const v = p?.hv_brands?.hv_vendors;
    if (p?.fulfilled_by !== "vendor" || !v) continue;
    const g = byVendor.get(v.id) ?? { v, lines: [] };
    g.lines.push({ sku: l.sku as string, name: l.name as string, qty: l.qty as number });
    byVendor.set(v.id, g);
  }
  const send = configuredSender().email;
  for (const { v, lines: ls } of byVendor.values()) {
    const token = randomBytes(32).toString("hex");
    const due = new Date(Date.now() + Math.max(1, v.lead_days) * 86_400_000).toISOString().slice(0, 10);
    const { error } = await db.from("hv_vendor_shipments").insert({ order_id: o.id, vendor_id: v.id, token_hash: vendorTokenHash(token), due_by: due });
    if (error) continue; // already sent for this order
    const to = o.ship_to;
    const link = `${SITE()}/v/${token}`;
    await orderEvent(db, o.id, "vendor_sent", `Sent to ${v.name} to ship directly (due by ${due}).`, "");
    if (send && v.email) {
      const body = [`Please ship Hairvana order #${o.number} directly to our customer:`, "", ...ls.map((l) => `${l.qty} × ${l.sku}  ${l.name}`), "", to ? [to.name, to.line1, to.line2, `${to.city}, ${to.state} ${to.postal_code}`].filter(Boolean).join("\n") : "", "", `When it ships, enter the tracking number here (no login needed):\n${link}`, "", `Please ship by ${due}. Thank you!`].join("\n");
      try { await send(v.email, `Hairvana drop-ship order #${o.number}`, body, { fromName: "Hairvana" }); } catch { /* HQ can resend */ }
    }
  }
}
