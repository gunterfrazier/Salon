"use server";

import { loadSalonProfile } from "@/lib/data/salon-profile";
import { loadSettings, orderEvent } from "@/lib/hairvana/server";
import { priceDirectCart } from "@/lib/hairvana/store-server";
import { storeCode, storeShipping } from "@/lib/hairvana/store";
import { openStoreDirectCheckout, supplyPaymentsReady, syncStoreDirect } from "@/lib/hairvana/stripe";
import { cleanShippingAddress } from "@/lib/store/checkout";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIn } from "@/lib/time/zone";

const UUID = /^[0-9a-f-]{36}$/i;
const site = () => (process.env.SITE_URL ?? "https://chairvana.app").replace(/\/$/, "");

/**
 * A client checks out Hairvana products from a salon's store. The order is
 * Hairvana's (paid to Hairvana, shipped by Hairvana) on the salon's account.
 */
export async function placeDirectOrder(slug: string, input: { cart: { variantId: string; qty: number }[]; name: string; email: string; phone: string; address: unknown }): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const salon = await loadSalonProfile(slug);
  if (!salon?.shopOpen) return { ok: false, error: "This shop isn't open right now." };
  if (salon.slug === "intensity-salon") return { ok: false, error: "This is a demonstration store. No real orders or payments are accepted." };
  if (!supplyPaymentsReady()) return { ok: false, error: "Online payments are unavailable right now. Try again later." };
  const name = String(input.name ?? "").trim().slice(0, 80);
  const email = String(input.email ?? "").trim().toLowerCase().slice(0, 254);
  const phone = String(input.phone ?? "").replace(/[^\d+]/g, "").slice(0, 20);
  if (!name) return { ok: false, error: "Add your name." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "Add an email for your receipt and tracking." };
  const address = cleanShippingAddress(input.address);
  if (!address) return { ok: false, error: "Enter a complete U.S. shipping address." };
  const cart = (Array.isArray(input.cart) ? input.cart : []).filter((c) => c && UUID.test(String(c.variantId))).slice(0, 20).map((c) => ({ variantId: String(c.variantId), qty: Number(c.qty) || 0 }));
  const db = createAdminClient();
  const today = todayIn(salon.timezone);
  const [priced, s] = await Promise.all([priceDirectCart(db, salon.id, cart, today), loadSettings(db)]);
  if ("error" in priced) return { ok: false, error: priced.error! };
  const subtotal = priced.lines.reduce((a, l) => a + l.line_cents, 0);
  const shipping = storeShipping(subtotal, s);
  const shipTo = { name, ...address };
  const expires = new Date(Date.now() + 35 * 60_000).toISOString();
  const { data: order, error } = await db.from("hv_orders").insert({
    business_id: salon.id, channel: "store", store_code: storeCode(), customer: { name, email, phone },
    placed_by_name: name, placed_by_email: null, status: "awaiting_payment", payment_method: "card", payment_status: "unpaid",
    fulfillment: "ship", ship_to: shipTo, subtotal_cents: subtotal, shipping_cents: shipping, tax_cents: 0, total_cents: subtotal + shipping,
    wholesale_cents: priced.lines.reduce((a, l) => a + l.wholesale_cents * l.qty, 0), checkout_expires_at: expires,
  }).select("id,number,shipping_cents,checkout_expires_at").single();
  if (error || !order) return { ok: false, error: "Couldn't start checkout. Try again." };
  await db.from("hv_order_lines").insert(priced.lines.map((l) => ({ ...l, order_id: order.id })));
  await orderEvent(db, order.id, "placed", `Store sale from ${salon.name}'s online shop. Waiting for the client to pay.`, name);
  try {
    const pay = await openStoreDirectCheckout({ ...order, customer: { name, email, phone }, ship_to: { ...address, line2: address.line2 ?? "" } }, priced.lines, `${site()}/s/${salon.slug}/shop`);
    await db.from("hv_orders").update({ checkout_session_id: pay.session }).eq("id", order.id);
    return { ok: true, url: pay.url };
  } catch {
    await db.from("hv_orders").update({ status: "cancelled", cancelled_at: new Date().toISOString() }).eq("id", order.id);
    return { ok: false, error: "Couldn't open the payment page. Try again in a minute." };
  }
}

/** On return from payment: confirms the order and tells everyone once. */
export async function confirmDirectOrder(slug: string, orderId: string): Promise<{ state: "paid" | "open" | "cancelled" | "none"; number?: number; code?: string; email?: string }> {
  if (!UUID.test(orderId)) return { state: "none" };
  const salon = await loadSalonProfile(slug);
  if (!salon) return { state: "none" };
  const db = createAdminClient();
  const { data: o } = await db.from("hv_orders").select("id,number,store_code,customer,business_id").eq("id", orderId).eq("channel", "store").eq("business_id", salon.id).maybeSingle();
  if (!o) return { state: "none" };
  let state: "paid" | "open" | "cancelled" | "none" = "none";
  try { state = await syncStoreDirect(db, o.id); } catch { state = "open"; }
  return { state, number: o.number, code: o.store_code ?? undefined, email: (o.customer as { email?: string } | null)?.email };
}
