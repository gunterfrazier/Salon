import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ShippingAddress } from "./checkout";

type StripeAccount = { id: string; charges_enabled: boolean; details_submitted: boolean };
type Session = {
  id: string;
  url: string | null;
  status: "open" | "complete" | "expired";
  payment_status: "paid" | "unpaid" | "no_payment_required";
  amount_total: number | null;
  currency: string | null;
  payment_intent: string | null;
  total_details: { amount_tax: number; amount_shipping: number } | null;
  metadata: { chairvana_store_order?: string } | null;
};

export const storeSite = () => (process.env.SITE_URL ?? "https://chairvana.app").replace(/\/$/, "");
export const stripeStoreConfigured = () => {
  const key = process.env.STRIPE_SECRET_KEY;
  return !!process.env.STRIPE_STORE_WEBHOOK_SECRET &&
    (!!key?.startsWith("sk_test_") || (process.env.STRIPE_STORE_LIVE === "1" && !!key?.startsWith("sk_live_")));
};

export function stripeStoreLive() {
  return process.env.STRIPE_SECRET_KEY?.startsWith("sk_live_") ?? false;
}

async function stripe<T>(path: string, options: { account?: string; values?: URLSearchParams; idempotency?: string } = {}): Promise<T> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!stripeStoreConfigured() || !key) throw new Error("Store payments are unavailable.");
  const headers = new Headers({ Authorization: `Bearer ${key}`, "Stripe-Version": "2025-03-31.basil" });
  if (options.account) headers.set("Stripe-Account", options.account);
  if (options.idempotency) headers.set("Idempotency-Key", options.idempotency);
  const reply = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: options.values ? "POST" : "GET", body: options.values, headers, cache: "no-store", signal: AbortSignal.timeout(12000),
  });
  if (!reply.ok) throw new Error(`Stripe store request failed (${reply.status}).`);
  return await reply.json() as T;
}

export function stripeStoreAvailableFor(businessId: string) {
  return stripeStoreConfigured() && (stripeStoreLive() ||
    (process.env.STRIPE_STORE_TEST_SALONS ?? "").split(",").map((id) => id.trim()).includes(businessId));
}

export async function getStorePaymentAccount(db: SupabaseClient, businessId: string) {
  if (!stripeStoreAvailableFor(businessId)) return null;
  const { data } = await db.from("businesses").select("stripe_store_account_id").eq("id", businessId).single();
  return typeof data?.stripe_store_account_id === "string" ? data.stripe_store_account_id as string : null;
}

export async function storeAccountReady(account: string) {
  const data = await stripe<StripeAccount>(`accounts/${encodeURIComponent(account)}`);
  return data.charges_enabled && data.details_submitted;
}

export async function startStoreOnboarding(db: SupabaseClient, businessId: string) {
  if (!stripeStoreAvailableFor(businessId)) throw new Error("Store payments are unavailable.");
  let account = await getStorePaymentAccount(db, businessId);
  if (!account) {
    const data = await stripe<StripeAccount>("accounts", {
      values: new URLSearchParams({ type: "standard", country: "US" }),
      idempotency: `store-account-${businessId}`,
    });
    const { data: saved, error } = await db.from("businesses").update({ stripe_store_account_id: data.id })
      .eq("id", businessId).is("stripe_store_account_id", null).select("stripe_store_account_id").maybeSingle();
    if (error) throw error;
    account = saved?.stripe_store_account_id ?? await getStorePaymentAccount(db, businessId);
  }
  if (!account) throw new Error("Unable to save Stripe account.");
  const settings = `${storeSite()}/app/settings/store`;
  const link = await stripe<{ url: string }>("account_links", { values: new URLSearchParams({
    account, type: "account_onboarding", refresh_url: `${settings}?stripe=refresh`, return_url: `${settings}?stripe=returned`,
  }) });
  return link.url;
}

export type PaymentOrder = {
  id: string;
  code: string;
  customer_name: string;
  email: string | null;
  stripe_account: string;
  payment_status: string;
  status: string;
  expires_at: string;
  checkout_session_id: string | null;
  shipping_cents: number;
  fulfillment: "pickup" | "shipping";
  shipping_address: ShippingAddress | null;
  shop_order_lines: { name: string; price_cents: number; qty: number }[];
};

export class StoreCheckoutExpired extends Error {}

const sessionPath = (id: string) => `checkout/sessions/${encodeURIComponent(id)}`;

export async function getPaymentOrder(db: SupabaseClient, id: string, businessId?: string): Promise<PaymentOrder | null> {
  const q = db.from("shop_orders").select("id,code,customer_name,email,stripe_account,payment_status,status,expires_at,checkout_session_id,shipping_cents,fulfillment,shipping_address,shop_order_lines(name,price_cents,qty)").eq("id", id);
  if (businessId) q.eq("business_id", businessId);
  const { data, error } = await q.maybeSingle();
  if (error) throw error;
  return data as PaymentOrder | null;
}

export async function openOrderPayment(db: SupabaseClient, order: PaymentOrder, slug: string, pickupAddress: ShippingAddress | null) {
  const account = order.stripe_account;
  const accountOpts = { account };
  const success = `${storeSite()}/s/${slug}/shop/order/${order.id}`;
  if (order.payment_status === "paid" || order.payment_status === "refund_review") return success;
  if (order.payment_status !== "awaiting" || order.status !== "reserved") throw new Error("This order is closed.");
  if (order.checkout_session_id) {
    const session = await stripe<Session>(sessionPath(order.checkout_session_id), accountOpts);
    if (session.status === "open" && session.url) return session.url;
    if (session.status === "complete") return success;
    throw new StoreCheckoutExpired();
  }
  const expires = Math.floor(Date.parse(order.expires_at) / 1000);
  if (expires - Math.floor(Date.now() / 1000) < 31 * 60) throw new StoreCheckoutExpired();
  const address = order.fulfillment === "shipping" ? order.shipping_address : pickupAddress;
  if (!address) throw new Error("The delivery address is missing.");
  // Checkout uses the saved shipping address for Stripe Tax. For pickup that
  // destination is the salon, where the customer actually takes the goods.
  const fields = new URLSearchParams({ name: order.customer_name, "shipping[name]": order.customer_name });
  if (order.email) fields.set("email", order.email);
  for (const [key, val] of Object.entries(address)) {
    if (val) fields.set(`shipping[address][${key}]`, val);
  }
  const customer = await stripe<{ id: string }>("customers", {
    ...accountOpts, values: fields, idempotency: `store-buyer-${order.id}`,
  });
  const form = new URLSearchParams({
    mode: "payment", customer: customer.id, "adaptive_pricing[enabled]": "false",
    "payment_method_types[0]": "card", "automatic_tax[enabled]": "true",
    success_url: success, cancel_url: `${success}?back=1`,
    expires_at: String(expires), "metadata[chairvana_store_order]": order.id,
    "payment_intent_data[metadata][chairvana_store_order]": order.id,
  });
  // Keep retry parameters stable even when two requests create the session together.
  [...order.shop_order_lines].sort((a, b) => a.name.localeCompare(b.name) || a.price_cents - b.price_cents || a.qty - b.qty)
    .forEach((line, i) => {
      form.set(`line_items[${i}][quantity]`, String(line.qty));
      form.set(`line_items[${i}][price_data][currency]`, "usd");
      form.set(`line_items[${i}][price_data][unit_amount]`, String(line.price_cents));
      form.set(`line_items[${i}][price_data][tax_behavior]`, "exclusive");
      form.set(`line_items[${i}][price_data][product_data][name]`, line.name);
    });
  if (order.shipping_cents > 0) {
    // The address is already set on the customer. A shipping line avoids
    // asking for the address again and uses Stripe's shipping tax code.
    const line = `line_items[${order.shop_order_lines.length}]`;
    form.set(`${line}[quantity]`, "1");
    form.set(`${line}[price_data][currency]`, "usd");
    form.set(`${line}[price_data][unit_amount]`, String(order.shipping_cents));
    form.set(`${line}[price_data][tax_behavior]`, "exclusive");
    form.set(`${line}[price_data][product_data][name]`, "Shipping");
    form.set(`${line}[price_data][product_data][tax_code]`, "txcd_92010001");
  }
  const session = await stripe<Session>("checkout/sessions", {
    ...accountOpts, values: form, idempotency: `store-checkout-${order.id}`,
  });
  if (!session.url) throw new Error("Unable to open payment.");
  const { data, error } = await db.from("shop_orders").update({ checkout_session_id: session.id })
    .eq("id", order.id).eq("status", "reserved").eq("payment_status", "awaiting")
    .gt("expires_at", new Date().toISOString())
    .or(`checkout_session_id.is.null,checkout_session_id.eq.${session.id}`).select("id").maybeSingle();
  if (error || !data) throw new Error("Unable to open payment.");
  return session.url;
}

export async function syncOrderPayment(db: SupabaseClient, order: PaymentOrder, knownSession?: Session) {
  if (order.payment_status !== "awaiting" || !order.checkout_session_id) return;
  const session = knownSession ?? await stripe<Session>(sessionPath(order.checkout_session_id), { account: order.stripe_account });
  if (session.id !== order.checkout_session_id || session.metadata?.chairvana_store_order !== order.id) {
    throw new Error("Stripe session does not match the order.");
  }
  if (session.status === "expired") {
    const { error } = await db.from("shop_orders").update({ status: "cancelled", cancelled_at: new Date().toISOString() })
      .eq("id", order.id).eq("status", "reserved").eq("payment_status", "awaiting").eq("checkout_session_id", session.id);
    if (error) throw error;
  } else if (session.status === "complete" && ["paid", "no_payment_required"].includes(session.payment_status)) {
    if (session.currency !== "usd" || !session.total_details || session.amount_total === null
      || session.total_details.amount_shipping !== 0) throw new Error("Unexpected store checkout total.");
    const { error } = await db.rpc("record_store_payment", {
      p_order: order.id, p_account: order.stripe_account, p_session: session.id, p_intent: session.payment_intent,
      p_total: session.amount_total, p_tax: session.total_details.amount_tax,
    });
    if (error) throw error;
  }
}

export async function reconcileExpiredStorePayments(db: SupabaseClient, now: Date) {
  if (!stripeStoreConfigured()) return;
  // An unbound session URL is never returned to a customer.
  await db.from("shop_orders").update({ status: "cancelled", cancelled_at: now.toISOString() })
    .eq("status", "reserved").eq("payment_status", "awaiting").is("checkout_session_id", null).lte("expires_at", now.toISOString());
  const { data } = await db.from("shop_orders").select("id").eq("status", "reserved").eq("payment_status", "awaiting")
    .not("checkout_session_id", "is", null).lte("expires_at", now.toISOString()).order("expires_at").limit(15);
  await Promise.allSettled((data ?? []).map(async ({ id }) => {
    const order = await getPaymentOrder(db, id);
    if (order) await syncOrderPayment(db, order);
  }));
}

export type StoreStripeEvent = {
  type: string;
  account?: string;
  livemode: boolean;
  data: { object: Session | { payment_intent: string | null; amount_refunded: number; metadata?: Session["metadata"] } };
};

export async function applyStoreStripeEvent(db: SupabaseClient, event: StoreStripeEvent) {
  if (!event.account || event.livemode !== stripeStoreLive()) return;
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.expired") {
    const session = event.data.object as Session;
    const id = session.metadata?.chairvana_store_order;
    if (!id) return;
    const order = await getPaymentOrder(db, id);
    if (order?.stripe_account === event.account && order.checkout_session_id === session.id) {
      await syncOrderPayment(db, order, session);
    }
  } else if (event.type === "charge.refunded") {
    const charge = event.data.object as { payment_intent: string | null; amount_refunded: number; metadata?: Session["metadata"] };
    const id = charge.metadata?.chairvana_store_order;
    if (!charge.payment_intent || !id) return;
    const order = await getPaymentOrder(db, id);
    if (order?.stripe_account !== event.account) return;
    if (order.payment_status === "awaiting") await syncOrderPayment(db, order);
    const { error } = await db.rpc("record_store_refund", {
      p_account: event.account, p_intent: charge.payment_intent, p_total: charge.amount_refunded,
    });
    if (error) throw error;
  }
}
