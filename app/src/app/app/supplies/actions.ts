"use server";

import { revalidatePath } from "next/cache";
import { cleanCart, ff, nowIn, placeOrderFor, tellHqAboutOrder } from "@/lib/hairvana/place";
import { pinHash } from "@/lib/hairvana/kiosk";
import { cleanKioskPin, weakPin } from "@/lib/kiosk/device";
import { denied, getContext } from "@/lib/context";
import { nextDeliveryDay } from "@/lib/hairvana/delivery";
import { redeemable } from "@/lib/hairvana/finance";
import { loyaltyRules, pointsBalance } from "@/lib/hairvana/finance-server";
import { dueOn, quote, termsCheck } from "@/lib/hairvana/orders";
import { loadAccount, loadCartVariants, loadSettings, openBalance, orderEvent } from "@/lib/hairvana/server";
import { openSupplyCheckout, supplyPaymentsReady, syncSupplyPayment } from "@/lib/hairvana/stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIn } from "@/lib/time/zone";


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
  const r = await placeOrderFor(createAdminClient(), { businessId: ctx.business.id, businessName: ctx.business.name, timezone: ctx.business.timezone, staffId: ctx.staff.id, staffName: ctx.staff.display_name, email: ctx.user.email ?? null, via: "portal" }, input);
  if (!r.ok) return r;
  if (!r.payUrl) revalidatePath("/app/supplies/orders");
  return { ok: true, id: r.id, payUrl: r.payUrl };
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

/** Sets (or clears) the PIN your salon uses to sign in at the Hairvana kiosk. */
export async function setKioskPin(pin: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const ctx = await getContext();
  const no = denied(ctx, "inventory.order");
  if (no) return no;
  const db = createAdminClient();
  if (!pin) {
    await db.from("hv_accounts").upsert({ business_id: ctx.business.id, kiosk_pin_hash: null }, { onConflict: "business_id" });
    return { ok: true };
  }
  const clean = cleanKioskPin(pin);
  if (!clean) return { ok: false, error: "Use 4 to 6 digits." };
  if (weakPin(clean)) return { ok: false, error: "That PIN is too easy to guess." };
  const { data: b } = await db.from("businesses").select("phone").eq("id", ctx.business.id).single();
  if (!String(b?.phone ?? "").replace(/\D/g, "")) return { ok: false, error: "Add your salon's phone number in Settings first; it's how you sign in at the kiosk." };
  await db.from("hv_accounts").upsert({ business_id: ctx.business.id, kiosk_pin_hash: pinHash(ctx.business.id, clean), kiosk_failed: 0, kiosk_locked_until: null }, { onConflict: "business_id" });
  return { ok: true };
}
