"use server";

import { revalidatePath } from "next/cache";
import { denied, getContext } from "@/lib/context";
import { nextDeliveryDay } from "@/lib/hairvana/delivery";
import { redeemable } from "@/lib/hairvana/finance";
import { awardPoints, loyaltyRules, pointsBalance } from "@/lib/hairvana/finance-server";
import { cleanAddress, dueOn, quote, termsCheck, type Fulfillment } from "@/lib/hairvana/orders";
import { loadAccount, loadCartVariants, loadSettings, openBalance, orderEvent } from "@/lib/hairvana/server";
import { openSupplyCheckout, supplyPaymentsReady, syncSupplyPayment } from "@/lib/hairvana/stripe";
import { configuredSender } from "@/lib/notify/provider";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIn } from "@/lib/time/zone";

const nowIn = (tz: string) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());

type Cart = { variantId: string; qty: number }[];
const UUID = /^[0-9a-f-]{36}$/i;
const cleanCart = (c: unknown): Cart => (Array.isArray(c) ? c : []).filter((x) => x && UUID.test(String(x.variantId))).map((x) => ({ variantId: String(x.variantId), qty: Number(x.qty) || 0 })).slice(0, 200);
const ff = (f: unknown): Fulfillment => (f === "pickup" || f === "delivery" ? f : "ship");
const fmtCents = (c: number) => `$${(c / 100).toFixed(2)}`;
const site = () => process.env.SITE_URL ?? "https://chairvana.app";

export interface CartQuote {
  lines: { variantId: string; name: string; sku: string; qty: number; unit: number; line: number; taxable: boolean }[];
  subtotal: number; shipping: number; tax: number; credit: number; total: number; problems: string[];
  card: boolean; deliveryOn: string | null; terms: { ok: boolean; reason?: string }; localDelivery: boolean; dueOn: string | null;
}

/** Prices the cart for this salon (no costs leave the server). */
export async function quoteCart(cart: unknown, fulfillment: unknown): Promise<CartQuote | { error: string }> {
  const ctx = await getContext();
  if (!ctx.can("inventory.order")) return { error: "Your role doesn't include supply orders. Ask the owner." };
  const db = createAdminClient();
  const c = cleanCart(cart);
  const [acct, s, vars, bal] = await Promise.all([loadAccount(db, ctx.business.id), loadSettings(db), loadCartVariants(db, c.map((x) => x.variantId)), openBalance(db, ctx.business.id)]);
  const today = todayIn(ctx.business.timezone);
  const q = quote(c, vars, acct, s, ff(fulfillment), today);
  const t = termsCheck(acct, bal, q.total);
  return {
    lines: q.lines.map((l) => ({ variantId: l.variantId, name: l.name, sku: l.sku, qty: l.qty, unit: l.unit_cents, line: l.line_cents, taxable: l.taxable })),
    subtotal: q.subtotal, shipping: q.shipping, tax: q.tax, credit: q.credit, total: q.total, problems: q.problems,
    card: supplyPaymentsReady(), deliveryOn: acct.route ? nextDeliveryDay(acct.route.weekdays, acct.route.cutoff, today, nowIn(ctx.business.timezone)) : null, terms: t.ok ? { ok: true } : { ok: false, reason: t.reason }, localDelivery: acct.localDelivery, dueOn: dueOn(acct.terms, today),
  };
}

/** Places the order: on account right away, or off to pay by card or bank. */
export async function placeSupplyOrder(input: { cart: unknown; fulfillment: unknown; address?: Record<string, string>; note?: string; pay: "card" | "terms" }): Promise<{ ok: true; id: string; payUrl?: string } | { ok: false; error: string }> {
  const ctx = await getContext();
  const no = denied(ctx, "inventory.order");
  if (no) return no;
  const db = createAdminClient();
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
    status: pay === "terms" ? "placed" : "awaiting_payment", payment_method: pay, payment_status: covered ? "paid" : pay === "terms" ? "invoiced" : "unpaid", paid_at: covered ? new Date().toISOString() : null,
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
      const checkout = await openSupplyCheckout(order, q.lines.map((l) => ({ name: l.name, qty: l.qty, unit_cents: l.unit_cents })), { shipping: q.shipping, tax: q.tax, credit: q.credit }, site());
      await db.from("hv_orders").update({ checkout_session_id: checkout.session }).eq("id", order.id);
      return { ok: true, id: order.id, payUrl: checkout.url };
    } catch {
      return { ok: false, error: "Couldn't open payment. Your order is saved; try paying again from Orders." };
    }
  }
  await tellHqAboutOrder(order.number, ctx.business.name, q.total, order.id);
  revalidatePath("/app/supplies/orders");
  return { ok: true, id: order.id };
}

async function tellHqAboutOrder(number: number, salon: string, total: number, id: string) {
  const send = configuredSender().email;
  if (!send) return;
  const db = createAdminClient();
  const [{ data: people }, s] = await Promise.all([db.from("hq_staff").select("email").eq("active", true).overlaps("roles", ["orders", "owner"]), loadSettings(db)]);
  const to = new Set([...(people ?? []).map((p) => p.email as string), ...(s.orderEmail ? [s.orderEmail] : [])]);
  for (const e of to) {
    try { await send(e, `New Hairvana order #${number} from ${salon}`, `${salon} placed order #${number} for $${(total / 100).toFixed(2)}.\n\nOpen it in HQ: ${process.env.HQ_URL ?? "https://hq.chairvana.app"}/hq/orders/${id}`, { fromName: "Chairvana HQ" }); } catch { /* the order stands */ }
  }
}

/** Pay (again) for an order waiting for payment. */
export async function payOrder(id: string): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const ctx = await getContext();
  const no = denied(ctx, "inventory.order");
  if (no) return no;
  const db = createAdminClient();
  const { data: o } = await db.from("hv_orders").select("id,number,total_cents,placed_by_email,status,shipping_cents,tax_cents,credit_cents,hv_order_lines(name,qty,unit_cents)").eq("id", id).eq("business_id", ctx.business.id).eq("channel", "supply").maybeSingle();
  if (!o || o.status !== "awaiting_payment") return { ok: false, error: "This order doesn't need a payment." };
  try {
    const pay = await openSupplyCheckout({ ...o, id: `${o.id}`, number: o.number, total_cents: o.total_cents, placed_by_email: o.placed_by_email }, (o.hv_order_lines as { name: string; qty: number; unit_cents: number }[]), { shipping: o.shipping_cents, tax: o.tax_cents, credit: o.credit_cents }, site());
    await db.from("hv_orders").update({ checkout_session_id: pay.session }).eq("id", o.id);
    return { ok: true, url: pay.url };
  } catch {
    return { ok: false, error: "Couldn't open payment. Try again." };
  }
}

/** On return from payment: brings the order up to date, then tells HQ once it's placed. */
export async function checkPayment(id: string): Promise<void> {
  const ctx = await getContext();
  const db = createAdminClient();
  const { data: before } = await db.from("hv_orders").select("status,number,total_cents").eq("id", id).eq("business_id", ctx.business.id).eq("channel", "supply").maybeSingle();
  if (!before || before.status !== "awaiting_payment") return;
  await syncSupplyPayment(db, id).catch(() => undefined);
  const { data: after } = await db.from("hv_orders").select("status").eq("id", id).single();
  if (after?.status === "placed") await tellHqAboutOrder(before.number, ctx.business.name, before.total_cents, id);
}

export async function cancelSupplyOrder(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const ctx = await getContext();
  const no = denied(ctx, "inventory.order");
  if (no) return no;
  const db = createAdminClient();
  const now = new Date().toISOString();
  const { data } = await db.from("hv_orders").update({ status: "cancelled", cancelled_at: now, updated_at: now }).eq("id", id).eq("business_id", ctx.business.id).eq("channel", "supply").in("status", ["awaiting_payment", "placed"]).neq("payment_status", "paid").select("id");
  if (!data?.length) return { ok: false, error: "This order is already being packed or was paid. Contact Hairvana to change it." };
  await orderEvent(db, id, "cancelled", "Cancelled by the salon.", ctx.staff.display_name);
  revalidatePath(`/app/supplies/orders/${id}`);
  return { ok: true };
}

/** Adds a delivered order to the salon's inventory (new products are created with their cost). */
export async function receiveSupplyOrder(id: string): Promise<{ ok: true; note: string } | { ok: false; error: string }> {
  const ctx = await getContext();
  if (!ctx.can("inventory.count") && !ctx.can("inventory.order")) return { ok: false, error: "Your role doesn't include receiving stock." };
  const db = createAdminClient();
  const { data: o } = await db.from("hv_orders").select("id,status,received_at,hv_order_lines(sku,upc,name,size_label,qty,unit_cents,variant_id)").eq("id", id).eq("business_id", ctx.business.id).eq("channel", "supply").maybeSingle();
  if (!o) return { ok: false, error: "Order not found." };
  if (o.received_at) return { ok: false, error: "This order was already added to inventory." };
  if (!["shipped", "delivered", "ready_for_pickup"].includes(o.status as string)) return { ok: false, error: "You can add it once it's on its way or delivered." };
  const { data: claimed } = await db.from("hv_orders").update({ received_at: new Date().toISOString() }).eq("id", id).is("received_at", null).select("id");
  if (!claimed?.length) return { ok: false, error: "This order was already added to inventory." };
  let made = 0;
  for (const l of o.hv_order_lines as { sku: string; upc: string | null; name: string; size_label: string; qty: number; unit_cents: number; variant_id: string | null }[]) {
    let product: { id: string } | null = null;
    if (l.upc) product = (await db.from("products").select("id").eq("business_id", ctx.business.id).eq("barcode", l.upc).eq("archived", false).limit(1).maybeSingle()).data;
    if (!product) product = (await db.from("products").select("id").eq("business_id", ctx.business.id).ilike("sku", l.sku).eq("archived", false).limit(1).maybeSingle()).data;
    if (!product) {
      const { data: p } = l.variant_id ? await db.from("hv_variants").select("hv_products(name,category,retail,professional,hv_brands(name))").eq("id", l.variant_id).maybeSingle() : { data: null };
      const hp = (p?.hv_products as unknown as { name: string; category: string; retail: boolean; professional: boolean; hv_brands: { name: string } | null } | null);
      const kind = hp ? (["color", "developer", "lightener", "treatment", "care"].includes(hp.category) && hp.professional ? hp.category : hp.retail && !hp.professional ? "retail" : "supply") : "supply";
      const { data: np } = await db.from("products").insert({ business_id: ctx.business.id, kind, brand: hp?.hv_brands?.name ?? "", name: hp?.name ?? l.name, variant_label: l.size_label.slice(0, 80), barcode: l.upc, sku: l.sku, vendor: "hairvana", cost_cents: l.unit_cents, unit: "each", on_hand: 0, catalog_type: hp?.retail && !hp?.professional ? "retail" : "professional" }).select("id").single();
      product = np;
      made++;
    } else {
      await db.from("products").update({ cost_cents: l.unit_cents }).eq("id", product.id);
    }
    if (product) await ctx.supabase.rpc("stock_move", { p: { product_id: product.id, reason: "received", change: l.qty, note: "Hairvana order" } });
  }
  await orderEvent(db, id, "received", "Added to the salon's inventory.", ctx.staff.display_name);
  revalidatePath(`/app/supplies/orders/${id}`);
  revalidatePath("/app/inventory");
  return { ok: true, note: `Added to inventory${made ? ` (${made} new product${made === 1 ? "" : "s"})` : ""}.` };
}

const CERT: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" };

export async function uploadResaleCert(form: FormData): Promise<{ ok: true } | { ok: false; error: string }> {
  const ctx = await getContext();
  if (ctx.staff.role !== "owner" && !ctx.can("inventory.order")) return { ok: false, error: "Ask the owner to upload the certificate." };
  const state = String(form.get("state") ?? "").trim().toUpperCase();
  const number = String(form.get("number") ?? "").trim().slice(0, 60);
  const file = form.get("file");
  if (!/^[A-Z]{2}$/.test(state)) return { ok: false, error: "Pick the state." };
  if (!(file instanceof File) || !CERT[file.type]) return { ok: false, error: "Use a PDF, JPG or PNG of the certificate." };
  if (file.size > 10 * 1024 * 1024) return { ok: false, error: "That file is too large (10 MB max)." };
  const db = createAdminClient();
  const path = `${ctx.business.id}/resale/${crypto.randomUUID()}.${CERT[file.type]}`;
  const { error } = await db.storage.from("hairvana-private").upload(path, file, { contentType: file.type });
  if (error) return { ok: false, error: "Upload failed. Try again." };
  await db.from("hv_tax_certs").insert({ business_id: ctx.business.id, state, cert_number: number, path, uploaded_by: ctx.staff.id });
  revalidatePath("/app/supplies/account");
  return { ok: true };
}

/** Turns loyalty points into supply credit, in whole steps. */
export async function redeemPoints(): Promise<{ ok: true; cents: number } | { ok: false; error: string }> {
  const ctx = await getContext();
  const no = denied(ctx, "inventory.order");
  if (no) return no;
  const db = createAdminClient();
  const [rules, bal] = await Promise.all([loyaltyRules(db), pointsBalance(db, ctx.business.id)]);
  const r = redeemable(bal, rules);
  if (!rules.on || !r.points) return { ok: false, error: `You need ${rules.redeemPoints} points to redeem.` };
  const { error } = await db.from("hv_loyalty").insert({ business_id: ctx.business.id, change: -r.points, reason: `Redeemed for $${(r.cents / 100).toFixed(2)} credit`, by_name: ctx.staff.display_name });
  if (error) return { ok: false, error: "Couldn't redeem. Try again." };
  await db.from("hv_credits").insert({ business_id: ctx.business.id, change_cents: r.cents, reason: `Loyalty points (${r.points.toLocaleString()})`, by_name: ctx.staff.display_name });
  revalidatePath("/app/supplies/account");
  return { ok: true, cents: r.cents };
}
