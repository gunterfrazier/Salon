import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { configuredSender } from "../notify/provider";
import { createAdminClient } from "../supabase/admin";
import { todayIn } from "../time/zone";
import { nextDeliveryDay } from "./delivery";
import { awardPoints } from "./finance-server";
import { cleanAddress, dueOn, quote, termsCheck, type Fulfillment } from "./orders";
import { loadAccount, loadCartVariants, loadSettings, openBalance, orderEvent } from "./server";
import { openSupplyCheckout, supplyPaymentsReady } from "./stripe";

/** Who is placing a supply order: a signed-in salon user, or a salon signed in at the Hairvana kiosk. */
export interface Placer { businessId: string; businessName: string; timezone: string; staffId: string | null; staffName: string; email: string | null; via: "portal" | "kiosk"; payBack?: (orderId: string) => string }

const UUID = /^[0-9a-f-]{36}$/i;
type Cart = { variantId: string; qty: number }[];
export const cleanCart = (c: unknown): Cart => (Array.isArray(c) ? c : []).filter((x) => x && UUID.test(String(x.variantId))).map((x) => ({ variantId: String(x.variantId), qty: Number(x.qty) || 0 })).slice(0, 200);
export const ff = (f: unknown): Fulfillment => (f === "pickup" || f === "delivery" ? f : "ship");
export const nowIn = (tz: string) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
const fmtCents = (c: number) => `$${(c / 100).toFixed(2)}`;
const site = () => process.env.SITE_URL ?? "https://chairvana.app";

/** Places the order: on account right away, or off to pay by card or bank. */
export async function placeOrderFor(db: SupabaseClient, who: Placer, input: { cart: unknown; fulfillment: unknown; address?: Record<string, string>; note?: string; pay: "card" | "terms" }): Promise<{ ok: true; id: string; number: number; payUrl?: string; total: number } | { ok: false; error: string }> {
  const ctx = { business: { id: who.businessId, name: who.businessName, timezone: who.timezone }, staff: { id: who.staffId, display_name: who.staffName }, user: { email: who.email } };
  const c = cleanCart(input.cart);
  const fulfillment = ff(input.fulfillment);
  const [acct, s, vars, bal] = await Promise.all([loadAccount(db, ctx.business.id), loadSettings(db), loadCartVariants(db, c.map((x) => x.variantId)), openBalance(db, ctx.business.id)]);
  const today = todayIn(ctx.business.timezone);
  const q = quote(c, vars, acct, s, fulfillment, today);
  if (!q.lines.length) return { ok: false, error: "Your cart is empty." };
  if (q.problems.length) return { ok: false, error: q.problems[0] };
  let shipTo = null;
  if (fulfillment !== "pickup") {
    shipTo = cleanAddress(input.address ?? {});
    if (!shipTo) return { ok: false, error: "Add a full delivery address (street, city, 2-letter state, ZIP)." };
  }
  const covered = q.total === 0;
  if (covered) { /* account credit covers it all */ }
  else if (input.pay === "terms") {
    const t = termsCheck(acct, bal, q.total);
    if (!t.ok) return { ok: false, error: t.reason };
  } else if (!supplyPaymentsReady()) return { ok: false, error: "Card payments aren't available yet. Pay on account or contact Hairvana." };
  const pay = covered ? "terms" : input.pay;
  const deliveryOn = fulfillment === "delivery" && acct.route ? nextDeliveryDay(acct.route.weekdays, acct.route.cutoff, today, nowIn(ctx.business.timezone)) : null;
  const { data: order, error } = await db.from("hv_orders").insert({
    business_id: ctx.business.id, placed_by: ctx.staff.id, placed_by_name: ctx.staff.display_name, placed_by_email: ctx.user.email ?? null,
    placed_via: who.via, status: pay === "terms" ? "placed" : "awaiting_payment", payment_method: pay, payment_status: covered ? "paid" : pay === "terms" ? "invoiced" : "unpaid", paid_at: covered ? new Date().toISOString() : null,
    fulfillment, ship_to: shipTo, subtotal_cents: q.subtotal, tax_cents: q.tax, shipping_cents: q.shipping, total_cents: q.total, credit_cents: q.credit, delivery_on: deliveryOn,
    due_on: pay === "terms" && !covered ? dueOn(acct.terms, today) : null, salon_note: String(input.note ?? "").trim().slice(0, 1000),
  }).select("id,number,total_cents,placed_by_email").single();
  if (error || !order) return { ok: false, error: "Couldn't place the order. Try again." };
  await db.from("hv_order_lines").insert(q.lines.map((l) => ({ order_id: order.id, variant_id: l.variantId, sku: l.sku, name: l.name, size_label: l.size_label, upc: l.upc, qty: l.qty, unit_cents: l.unit_cents, line_cents: l.line_cents, taxable: l.taxable, cost_cents: l.cost_cents })));
  if (shipTo) await db.from("hv_accounts").upsert({ business_id: ctx.business.id, ship_to: shipTo, updated_at: new Date().toISOString() }, { onConflict: "business_id" });
  if (covered) await awardPoints(db, order.id);
  if (q.credit) await db.from("hv_credits").insert({ business_id: ctx.business.id, change_cents: -q.credit, reason: `Used on order #${order.number}`, order_id: order.id, by_name: ctx.staff.display_name });
  await orderEvent(db, order.id, "placed", covered ? "Placed, paid with account credit." : pay === "terms" ? `Placed on account${q.credit ? ` after ${fmtCents(q.credit)} credit` : ""}.` : "Waiting for payment.", ctx.staff.display_name);
  if (pay === "card") {
    try {
      const checkout = await openSupplyCheckout(order, q.lines.map((l) => ({ name: l.name, qty: l.qty, unit_cents: l.unit_cents })), { shipping: q.shipping, tax: q.tax, credit: q.credit, back: who.payBack?.(order.id) }, site());
      await db.from("hv_orders").update({ checkout_session_id: checkout.session }).eq("id", order.id);
      return { ok: true, id: order.id, number: order.number, total: q.total, payUrl: checkout.url };
    } catch {
      return { ok: false, error: "Couldn't open payment. Your order is saved; try paying again from Orders." };
    }
  }
  await tellHqAboutOrder(order.number, ctx.business.name, q.total, order.id);
  return { ok: true, id: order.id, number: order.number, total: q.total };
}

export async function tellHqAboutOrder(number: number, salon: string, total: number, id: string) {
  const send = configuredSender().email;
  if (!send) return;
  const db = createAdminClient();
  const [{ data: people }, s] = await Promise.all([db.from("hq_staff").select("email").eq("active", true).overlaps("roles", ["orders", "owner"]), loadSettings(db)]);
  const to = new Set([...(people ?? []).map((p) => p.email as string), ...(s.orderEmail ? [s.orderEmail] : [])]);
  for (const e of to) {
    try { await send(e, `New Hairvana order #${number} from ${salon}`, `${salon} placed order #${number} for $${(total / 100).toFixed(2)}.\n\nOpen it in HQ: ${process.env.HQ_URL ?? "https://hq.chairvana.app"}/hq/orders/${id}`, { fromName: "Chairvana HQ" }); } catch { /* the order stands */ }
  }
}
