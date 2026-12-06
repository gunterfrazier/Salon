/** Hairvana supply orders: pricing a cart, tax, shipping, net terms, order steps and reorder suggestions. Cents throughout. */
import { salonPrice, type PriceVariant } from "./catalog";

export interface CartVariant extends PriceVariant {
  id: string;
  sku: string;
  name: string;
  size_label: string;
  upc: string | null;
  /** Retail-only products can be bought for resale (tax-exempt with a certificate). */
  retailOnly: boolean;
  active: boolean;
}

export interface Account {
  tierBp: number;
  overrides: Map<string, number>;
  taxRateBp: number;
  resaleExempt: boolean;
  terms: "none" | "net15" | "net30";
  creditLimitCents: number;
  onHold: boolean;
  localDelivery: boolean;
  /** Credit on the account (from returns), used automatically. */
  creditCents?: number;
}

export interface Settings { freeShipOverCents: number; flatShipCents: number; deliveryCents: number }
export type Fulfillment = "ship" | "pickup" | "delivery";

export interface Quote {
  lines: { variantId: string; sku: string; name: string; size_label: string; upc: string | null; qty: number; unit_cents: number; line_cents: number; taxable: boolean; cost_cents: number | null }[];
  subtotal: number;
  shipping: number;
  tax: number;
  /** Credit used on this order. */
  credit: number;
  /** What's left to pay after credit. */
  total: number;
  problems: string[];
}

/** Prices a cart for one salon. Lines for products no longer sold are dropped with a note. */
export function quote(cart: { variantId: string; qty: number }[], variants: Map<string, CartVariant>, acct: Account, s: Settings, fulfillment: Fulfillment, today: string): Quote {
  const problems: string[] = [];
  const lines: Quote["lines"] = [];
  for (const c of cart) {
    const v = variants.get(c.variantId);
    const qty = Math.max(0, Math.min(999, Math.round(c.qty)));
    if (!qty) continue;
    if (!v || !v.active) { problems.push(`${v?.name ?? "An item"} is no longer available and was removed.`); continue; }
    const byCase = !!v.case_pack && v.case_pack > 1 && qty >= v.case_pack;
    const unit = salonPrice(v, { tierBp: acct.tierBp, override: acct.overrides.get(v.id) ?? null, today, byCase });
    lines.push({ variantId: v.id, sku: v.sku, name: v.name, size_label: v.size_label, upc: v.upc, qty, unit_cents: unit, line_cents: unit * qty, taxable: !(acct.resaleExempt && v.retailOnly), cost_cents: v.cost_cents ?? null });
  }
  const subtotal = lines.reduce((a, l) => a + l.line_cents, 0);
  if (fulfillment === "delivery" && !acct.localDelivery) problems.push("Local delivery isn't set up for your salon yet.");
  const shipping = fulfillment === "pickup" ? 0 : fulfillment === "delivery" ? s.deliveryCents : subtotal >= s.freeShipOverCents ? 0 : lines.length ? s.flatShipCents : 0;
  const taxable = lines.filter((l) => l.taxable).reduce((a, l) => a + l.line_cents, 0);
  const tax = Math.round((taxable * acct.taxRateBp) / 10000);
  const gross = subtotal + shipping + tax;
  const credit = Math.max(0, Math.min(acct.creditCents ?? 0, gross));
  return { lines, subtotal, shipping, tax, credit, total: gross - credit, problems };
}

/** Can this order go on the salon's account (net terms)? */
export function termsCheck(acct: Account, openBalanceCents: number, totalCents: number): { ok: true } | { ok: false; reason: string } {
  if (acct.terms === "none") return { ok: false, reason: "Paying on account isn't set up for your salon. Pay by card or bank, or ask Hairvana about terms." };
  if (acct.onHold) return { ok: false, reason: "Your account is on hold. Pay by card, or contact Hairvana." };
  if (openBalanceCents + totalCents > acct.creditLimitCents) return { ok: false, reason: `This order is over your available credit (${dollars(Math.max(0, acct.creditLimitCents - openBalanceCents))} left). Pay by card, or pay down your balance.` };
  return { ok: true };
}

const dollars = (c: number) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function dueOn(terms: Account["terms"], today: string): string | null {
  if (terms === "none") return null;
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + (terms === "net15" ? 15 : 30));
  return d.toISOString().slice(0, 10);
}

export const ORDER_STATUSES = [
  { key: "awaiting_payment", hq: "Waiting for payment", salon: "Waiting for payment" },
  { key: "placed", hq: "New", salon: "Placed" },
  { key: "processing", hq: "Being packed", salon: "Being packed" },
  { key: "ready_for_pickup", hq: "Ready for pickup", salon: "Ready for pickup" },
  { key: "shipped", hq: "Shipped", salon: "On the way" },
  { key: "delivered", hq: "Delivered", salon: "Delivered" },
  { key: "cancelled", hq: "Cancelled", salon: "Cancelled" },
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number]["key"];
export const orderStatus = (s: string) => ORDER_STATUSES.find((x) => x.key === s) ?? ORDER_STATUSES[1];

/** The next steps HQ can take from each status. */
export function nextSteps(status: string, fulfillment: string): OrderStatus[] {
  switch (status) {
    case "placed": return ["processing", "cancelled"];
    case "processing": return fulfillment === "pickup" ? ["ready_for_pickup", "cancelled"] : fulfillment === "delivery" ? ["shipped", "delivered", "cancelled"] : ["shipped", "cancelled"];
    case "ready_for_pickup": return ["delivered"];
    case "shipped": return ["delivered"];
    case "awaiting_payment": return ["cancelled"];
    default: return [];
  }
}

/**
 * What to reorder: salon products at or under their minimum that match a
 * Hairvana size by UPC or SKU, filled up to their maximum (or twice the minimum).
 */
export function reorderSuggestions(products: { barcode: string | null; sku: string | null; on_hand: number; min_qty: number | null; max_qty: number | null; name: string }[], variants: { id: string; upc: string | null; sku: string }[]): { variantId: string; qty: number; product: string }[] {
  const byUpc = new Map(variants.filter((v) => v.upc).map((v) => [v.upc!, v.id]));
  const bySku = new Map(variants.map((v) => [v.sku.toUpperCase(), v.id]));
  const out: { variantId: string; qty: number; product: string }[] = [];
  for (const p of products) {
    if (p.min_qty === null || p.on_hand > p.min_qty) continue;
    const id = (p.barcode && byUpc.get(p.barcode.replace(/\s/g, ""))) || (p.sku && bySku.get(p.sku.toUpperCase()));
    if (!id || out.some((o) => o.variantId === id)) continue;
    const target = p.max_qty ?? Math.max(p.min_qty * 2, p.min_qty + 1);
    out.push({ variantId: id, qty: Math.max(1, Math.ceil(target - p.on_hand)), product: p.name });
  }
  return out;
}

/** Cleans a delivery address. */
export function cleanAddress(a: Partial<Record<"name" | "line1" | "line2" | "city" | "state" | "postal_code", string>>) {
  const t = (s: unknown, n: number) => String(s ?? "").trim().slice(0, n);
  const v = { name: t(a.name, 80), line1: t(a.line1, 120), line2: t(a.line2, 120), city: t(a.city, 80), state: t(a.state, 2).toUpperCase(), postal_code: t(a.postal_code, 10) };
  if (!v.line1 || !v.city || !/^[A-Z]{2}$/.test(v.state) || !/^\d{5}(-\d{4})?$/.test(v.postal_code)) return null;
  return v;
}
