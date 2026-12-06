"use server";

import { cookies } from "next/headers";
import { findPickup, HVK_DEVICE, HVK_SALON, kioskFromKey, pairWithCode, readSalonToken, salonSignIn, salonToken, SALON_MINUTES } from "@/lib/hairvana/kiosk";
import { moveOrder } from "@/lib/hairvana/order-flow";
import { quote, termsCheck } from "@/lib/hairvana/orders";
import { cleanCart, ff, placeOrderFor } from "@/lib/hairvana/place";
import { loadAccount, loadCartVariants, loadSettings, openBalance, shopCatalog, type ShopProduct } from "@/lib/hairvana/server";
import { supplyPaymentsReady } from "@/lib/hairvana/stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIn } from "@/lib/time/zone";

type Fail = { ok: false; error: string };
const GONE: Fail = { ok: false, error: "This tablet isn't set up as a Hairvana kiosk. Ask the front desk." };
const OUT: Fail = { ok: false, error: "You were signed out. Sign in again." };
const DEVICE_AGE = 400 * 24 * 60 * 60;

async function kiosk() {
  const db = createAdminClient();
  const k = await kioskFromKey(db, (await cookies()).get(HVK_DEVICE)?.value);
  return k ? { db, k } : null;
}

/** The salon signed in on this tablet (and keeps the session alive while they shop). */
async function salon() {
  const x = await kiosk();
  if (!x) return null;
  const jar = await cookies();
  const biz = readSalonToken(jar.get(HVK_SALON)?.value, x.k.id);
  if (!biz) return null;
  const { data: b } = await x.db.from("businesses").select("id,name,timezone,status").eq("id", biz).maybeSingle();
  if (!b || b.status !== "active") return null;
  jar.set(HVK_SALON, salonToken(biz, x.k.id), { httpOnly: true, secure: true, sameSite: "strict", path: "/hvk", maxAge: SALON_MINUTES * 60 });
  return { ...x, b: b as { id: string; name: string; timezone: string } };
}

export async function pairKiosk(code: string): Promise<{ ok: true } | Fail> {
  const key = await pairWithCode(createAdminClient(), String(code ?? "").trim());
  if (!key) return { ok: false, error: "That code didn't work or has expired. Ask HQ for a new one." };
  (await cookies()).set(HVK_DEVICE, key, { httpOnly: true, secure: true, sameSite: "strict", path: "/hvk", maxAge: DEVICE_AGE });
  return { ok: true };
}

export async function kioskSignIn(phone: string, pin: string): Promise<{ ok: true; name: string } | Fail> {
  const x = await kiosk();
  if (!x) return GONE;
  const r = await salonSignIn(x.db, phone, pin);
  if (!r.ok) return r;
  (await cookies()).set(HVK_SALON, salonToken(r.businessId, x.k.id), { httpOnly: true, secure: true, sameSite: "strict", path: "/hvk", maxAge: SALON_MINUTES * 60 });
  return { ok: true, name: r.name };
}

export async function kioskSignOut(): Promise<void> {
  (await cookies()).delete({ name: HVK_SALON, path: "/hvk" });
}

export async function kioskCatalog(): Promise<{ ok: true; salon: string; products: ShopProduct[]; terms: boolean; card: boolean } | Fail> {
  const s = await salon();
  if (!s) return OUT;
  const acct = await loadAccount(s.db, s.b.id);
  const products = await shopCatalog(s.db, acct, todayIn(s.b.timezone));
  return { ok: true, salon: s.b.name, products, terms: acct.terms !== "none" && !acct.onHold, card: supplyPaymentsReady() };
}

export async function kioskQuote(cart: unknown, fulfillment: "pickup" | "ship") {
  const s = await salon();
  if (!s) return OUT;
  const c = cleanCart(cart);
  const [acct, st, vars, bal] = await Promise.all([loadAccount(s.db, s.b.id), loadSettings(s.db), loadCartVariants(s.db, c.map((x) => x.variantId)), openBalance(s.db, s.b.id)]);
  const q = quote(c, vars, acct, st, ff(fulfillment), todayIn(s.b.timezone));
  const t = termsCheck(acct, bal, q.total);
  return { ok: true as const, subtotal: q.subtotal, shipping: q.shipping, tax: q.tax, credit: q.credit, total: q.total, problems: q.problems, terms: t.ok, termsWhy: t.ok ? "" : t.reason, shipTo: acct.shipTo };
}

/** Places the order from the kiosk. Card payments open on the salon's phone through a QR code. */
export async function kioskPlace(input: { cart: unknown; fulfillment: "pickup" | "ship"; pay: "terms" | "card"; name: string; note: string }): Promise<{ ok: true; number: number; payUrl?: string } | Fail> {
  const s = await salon();
  if (!s) return OUT;
  const name = String(input.name ?? "").trim().slice(0, 60) || "Kiosk";
  const acct = await loadAccount(s.db, s.b.id);
  if (input.fulfillment === "ship" && !acct.shipTo) return { ok: false, error: "We don't have a shipping address for your salon yet. Choose pickup, or order from Chairvana." };
  const site = (process.env.SITE_URL ?? "https://chairvana.app").replace(/\/$/, "");
  const r = await placeOrderFor(s.db, { businessId: s.b.id, businessName: s.b.name, timezone: s.b.timezone, staffId: null, staffName: `${name} (kiosk)`, email: null, via: "kiosk", payBack: () => `${site}/hvk/paid` }, { cart: input.cart, fulfillment: input.fulfillment, address: acct.shipTo ?? undefined, note: String(input.note ?? "").slice(0, 500), pay: input.pay });
  if (!r.ok) return r;
  return { ok: true, number: r.number, payUrl: r.payUrl };
}

export async function kioskFindPickup(code: string) {
  const x = await kiosk();
  if (!x) return GONE;
  return findPickup(x.db, x.k, String(code ?? "").trim());
}

/** "I've got it": the order is picked up and its locker is free again. */
export async function kioskPickedUp(orderId: string, code: string): Promise<{ ok: true } | Fail> {
  const x = await kiosk();
  if (!x) return GONE;
  const f = await findPickup(x.db, x.k, String(code ?? "").trim());
  if (!f.ok || f.order.id !== orderId) return { ok: false, error: "Enter your pickup code again." };
  return moveOrder(x.db, orderId, "delivered", `Kiosk: ${x.k.name}`, { note: f.order.locker ? `Picked up from locker ${f.order.locker} at the kiosk.` : "Picked up at the kiosk.", delivered: { to: `${f.order.salon} (kiosk pickup)` } });
}
