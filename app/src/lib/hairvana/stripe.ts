import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { orderEvent } from "./server";

/** Card and bank (ACH) payments for supply orders, on Hairvana's own Stripe account. */
type Session = { id: string; url: string | null; status: "open" | "complete" | "expired"; payment_status: "paid" | "unpaid" | "no_payment_required"; amount_total: number | null; amount_subtotal?: number | null; payment_intent: string | null; total_details?: { amount_tax: number } | null; metadata: { chairvana_supply_order?: string; chairvana_store_dropship?: string } | null };

export const supplyPaymentsReady = () => {
  const key = process.env.STRIPE_SECRET_KEY;
  return !!key && (key.startsWith("sk_test_") || (process.env.STRIPE_STORE_LIVE === "1" && key.startsWith("sk_live_")));
};

async function stripe<T>(path: string, values?: URLSearchParams, idempotency?: string): Promise<T> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!supplyPaymentsReady() || !key) throw new Error("Card payments aren't available.");
  const headers = new Headers({ Authorization: `Bearer ${key}`, "Stripe-Version": "2025-03-31.basil" });
  if (idempotency) headers.set("Idempotency-Key", idempotency);
  const r = await fetch(`https://api.stripe.com/v1/${path}`, { method: values ? "POST" : "GET", body: values, headers, cache: "no-store", signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error(`Stripe request failed (${r.status}).`);
  return (await r.json()) as T;
}

export async function openSupplyCheckout(order: { id: string; number: number; total_cents: number; placed_by_email: string | null }, lines: { name: string; qty: number; unit_cents: number }[], extras: { shipping: number; tax: number; credit?: number; back?: string }, site: string): Promise<{ url: string; session: string }> {
  const back = extras.back ?? `${site}/app/supplies/orders/${order.id}`;
  const f = new URLSearchParams({
    mode: "payment", success_url: `${back}?paid=1`, cancel_url: `${back}?back=1`,
    "payment_method_types[0]": "card", "payment_method_types[1]": "us_bank_account",
    "metadata[chairvana_supply_order]": order.id, "payment_intent_data[metadata][chairvana_supply_order]": order.id,
    "payment_intent_data[description]": `Hairvana order #${order.number}`,
  });
  if (order.placed_by_email) f.set("customer_email", order.placed_by_email);
  const all = [...lines.map((l) => ({ name: l.name, qty: l.qty, cents: l.unit_cents })), ...(extras.shipping ? [{ name: "Shipping", qty: 1, cents: extras.shipping }] : []), ...(extras.tax ? [{ name: "Sales tax", qty: 1, cents: extras.tax }] : [])];
  // Stripe has no negative lines: with account credit, charge one line for what's left.
  const items = extras.credit ? [{ name: `Hairvana order #${order.number} (after ${(extras.credit / 100).toFixed(2)} credit)`, qty: 1, cents: order.total_cents }] : all;
  items.forEach((l, i) => {
    f.set(`line_items[${i}][quantity]`, String(l.qty));
    f.set(`line_items[${i}][price_data][currency]`, "usd");
    f.set(`line_items[${i}][price_data][unit_amount]`, String(l.cents));
    f.set(`line_items[${i}][price_data][product_data][name]`, l.name.slice(0, 250));
  });
  const s = await stripe<Session>("checkout/sessions", f, `hv-checkout-${order.id}`);
  if (!s.url) throw new Error("Couldn't open payment.");
  return { url: s.url, session: s.id };
}

/** Brings an order up to date with its Stripe checkout (on return, and from the webhook). */
export async function syncSupplyPayment(db: SupabaseClient, orderId: string, known?: Session): Promise<void> {
  const { data: o } = await db.from("hv_orders").select("id,number,business_id,status,payment_status,checkout_session_id,total_cents,credit_cents").eq("id", orderId).maybeSingle();
  if (!o?.checkout_session_id || o.payment_status === "paid") return;
  const s = known ?? (await stripe<Session>(`checkout/sessions/${encodeURIComponent(o.checkout_session_id as string)}`));
  if (s.id !== o.checkout_session_id || s.metadata?.chairvana_supply_order !== o.id) throw new Error("Payment doesn't match the order.");
  const now = new Date().toISOString();
  if (s.status === "expired" && o.status === "awaiting_payment") {
    const { data: gone } = await db.from("hv_orders").update({ status: "cancelled", cancelled_at: now, updated_at: now }).eq("id", o.id).eq("status", "awaiting_payment").select("id");
    if (gone?.length) {
      await orderEvent(db, o.id, "cancelled", "Payment wasn't finished in time.");
      if (o.credit_cents > 0) await db.from("hv_credits").insert({ business_id: o.business_id, change_cents: o.credit_cents, reason: `Order #${o.number} not paid`, order_id: o.id, by_name: "" });
    }
  } else if (s.status === "complete") {
    if (s.amount_total !== o.total_cents) throw new Error("Payment total doesn't match the order.");
    const paid = s.payment_status === "paid";
    const { data: moved } = await db.from("hv_orders").update({ status: o.status === "awaiting_payment" ? "placed" : o.status, payment_status: paid ? "paid" : "unpaid", paid_at: paid ? now : null, paid_cents: paid ? o.total_cents : 0, payment_intent: s.payment_intent, updated_at: now }).eq("id", o.id).neq("payment_status", "paid").select("id");
    if (moved?.length) {
      await orderEvent(db, o.id, paid ? "paid" : "payment_processing", paid ? "Paid online." : "Bank payment is clearing (usually 3 to 5 business days).");
      if (paid) { const { awardPoints } = await import("./finance-server"); await awardPoints(db, o.id); }
    }
  }
}

/** Webhook: a bank payment cleared or failed after checkout. */
export async function applySupplyEvent(db: SupabaseClient, ev: { type: string; data: { object: Session } }) {
  const direct = ev.data.object.metadata?.chairvana_store_dropship;
  if (direct) {
    if (ev.type.startsWith("checkout.session.")) await syncStoreDirect(db, direct, ev.data.object);
    return;
  }
  const id = ev.data.object.metadata?.chairvana_supply_order;
  if (!id) return;
  if (ev.type === "checkout.session.completed" || ev.type === "checkout.session.expired") return syncSupplyPayment(db, id, ev.data.object);
  if (ev.type === "checkout.session.async_payment_succeeded") {
    const now = new Date().toISOString();
    const { data } = await db.from("hv_orders").update({ payment_status: "paid", paid_at: now, updated_at: now }).eq("id", id).neq("payment_status", "paid").select("id");
    if (data?.length) await orderEvent(db, id, "paid", "Bank payment cleared.");
  }
  if (ev.type === "checkout.session.async_payment_failed") await orderEvent(db, id, "payment_failed", "The bank payment failed. Hairvana will contact the salon.");
}

/**
 * Checkout for a client buying Hairvana products from a salon's online store.
 * Stripe Tax works out sales tax from the ship-to address (Hairvana collects
 * and keeps it to remit). Card only, so the sale is final at checkout.
 */
export async function openStoreDirectCheckout(order: { id: string; number: number; shipping_cents: number; checkout_expires_at: string; customer: { name: string; email: string; phone?: string }; ship_to: Record<string, string> }, lines: { name: string; qty: number; unit_cents: number }[], back: string): Promise<{ url: string; session: string }> {
  const c = new URLSearchParams({ name: order.customer.name, email: order.customer.email, "shipping[name]": order.customer.name });
  if (order.customer.phone) c.set("phone", order.customer.phone);
  for (const [k, v] of Object.entries({ line1: order.ship_to.line1, line2: order.ship_to.line2, city: order.ship_to.city, state: order.ship_to.state, postal_code: order.ship_to.postal_code, country: "US" })) if (v) c.set(`shipping[address][${k}]`, v);
  const customer = await stripe<{ id: string }>("customers", c, `hv-store-buyer-${order.id}`);
  const f = new URLSearchParams({
    mode: "payment", customer: customer.id, "payment_method_types[0]": "card", "automatic_tax[enabled]": "true",
    success_url: `${back}?direct=${order.id}`, cancel_url: `${back}?direct=${order.id}&back=1`,
    expires_at: String(Math.floor(Date.parse(order.checkout_expires_at) / 1000)),
    "metadata[chairvana_store_dropship]": order.id, "payment_intent_data[metadata][chairvana_store_dropship]": order.id,
    "payment_intent_data[description]": `Hairvana store order #${order.number}`,
  });
  lines.forEach((l, i) => {
    f.set(`line_items[${i}][quantity]`, String(l.qty));
    f.set(`line_items[${i}][price_data][currency]`, "usd");
    f.set(`line_items[${i}][price_data][unit_amount]`, String(l.unit_cents));
    f.set(`line_items[${i}][price_data][tax_behavior]`, "exclusive");
    f.set(`line_items[${i}][price_data][product_data][name]`, l.name.slice(0, 250));
  });
  if (order.shipping_cents > 0) {
    const i = lines.length;
    f.set(`line_items[${i}][quantity]`, "1");
    f.set(`line_items[${i}][price_data][currency]`, "usd");
    f.set(`line_items[${i}][price_data][unit_amount]`, String(order.shipping_cents));
    f.set(`line_items[${i}][price_data][tax_behavior]`, "exclusive");
    f.set(`line_items[${i}][price_data][product_data][name]`, "Shipping");
    f.set(`line_items[${i}][price_data][product_data][tax_code]`, "txcd_92010001");
  }
  const s = await stripe<Session>("checkout/sessions", f, `hv-store-checkout-${order.id}`);
  if (!s.url) throw new Error("Couldn't open payment.");
  return { url: s.url, session: s.id };
}

/** Brings a store drop-ship order up to date with its checkout: paid → placed (tax recorded), expired → cancelled. */
export async function syncStoreDirect(db: SupabaseClient, orderId: string, known?: Session): Promise<"paid" | "open" | "cancelled" | "none"> {
  const { data: o } = await db.from("hv_orders").select("id,status,payment_status,checkout_session_id,subtotal_cents,shipping_cents").eq("id", orderId).eq("channel", "store").maybeSingle();
  if (!o?.checkout_session_id) return "none";
  if (o.payment_status === "paid") return "paid";
  if (o.status === "cancelled") return "cancelled";
  const s = known ?? (await stripe<Session>(`checkout/sessions/${encodeURIComponent(o.checkout_session_id as string)}`));
  if (s.id !== o.checkout_session_id || s.metadata?.chairvana_store_dropship !== o.id) throw new Error("Payment doesn't match the order.");
  const now = new Date().toISOString();
  if (s.status === "expired") {
    const { data: gone } = await db.from("hv_orders").update({ status: "cancelled", cancelled_at: now, updated_at: now }).eq("id", o.id).eq("status", "awaiting_payment").select("id");
    if (gone?.length) await orderEvent(db, o.id, "cancelled", "The client didn't finish paying.");
    return "cancelled";
  }
  if (s.status !== "complete" || s.payment_status !== "paid") return "open";
  const tax = s.total_details?.amount_tax ?? 0;
  if (s.amount_total !== o.subtotal_cents + o.shipping_cents + tax) throw new Error("Payment total doesn't match the order.");
  const { data: moved } = await db.from("hv_orders").update({ status: "placed", payment_status: "paid", paid_at: now, payment_intent: s.payment_intent, tax_cents: tax, total_cents: s.amount_total, updated_at: now }).eq("id", o.id).eq("status", "awaiting_payment").select("id");
  if (moved?.length) {
    await orderEvent(db, o.id, "paid", "The client paid online.");
    const { announceStoreSale } = await import("./order-flow");
    await announceStoreSale(db, o.id);
  }
  return "paid";
}

/** Timer: store checkouts the client walked away from stop holding stock once their payment page has expired. */
export async function expireStoreCheckouts(db: SupabaseClient, now = new Date()) {
  const { data } = await db.from("hv_orders").select("id").eq("channel", "store").eq("status", "awaiting_payment").lt("checkout_expires_at", new Date(now.getTime() - 10 * 60_000).toISOString()).limit(50);
  for (const o of data ?? []) {
    try { await syncStoreDirect(db, o.id as string); } catch { /* try again next run */ }
  }
}
