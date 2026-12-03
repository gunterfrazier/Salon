/**
 * The salon's online store (pickup first): pure rules for what's shown, how
 * stock reads to a shopper, and cleaning a cart and a buyer's details.
 */
import type { ProductDelivery } from "./checkout";
import { phoneKey } from "../clients/import";

export const MAX_LINES = 20;
export const MAX_QTY = 20;
/** Days a pickup order holds its items before they go back on the shelf. */
export const DEFAULT_HOLD_DAYS = 3;

export interface ShopProduct {
  id: string;
  name: string;
  brand: string;
  variant: string | null;
  group: string | null;
  priceCents: number;
  available: number;
  photo: string | null;
  size?: string | null;
  delivery: ProductDelivery;
}

/** How stock reads to a shopper: exact counts only when they're low. */
export function stockLabel(available: number): { label: string; canBuy: boolean } {
  const n = Math.floor(available);
  if (n <= 0) return { label: "Out of stock", canBuy: false };
  if (n <= 3) return { label: `Only ${n} left`, canBuy: true };
  return { label: "In stock", canBuy: true };
}

/** A cart from the browser: known products, whole quantities, merged, within limits. */
export function cleanCart(raw: unknown, known: Set<string>): { ok: true; items: { product_id: string; qty: number }[] } | { ok: false; error: string } {
  if (!Array.isArray(raw) || raw.length === 0) return { ok: false, error: "Your bag is empty." };
  const merged = new Map<string, number>();
  for (const r of raw) {
    const id = (r as { productId?: unknown })?.productId;
    const qty = Number((r as { qty?: unknown })?.qty);
    if (typeof id !== "string" || !known.has(id)) return { ok: false, error: "Something in your bag isn't for sale any more. Refresh the page." };
    if (!Number.isInteger(qty) || qty < 1) return { ok: false, error: "Check the quantities." };
    merged.set(id, (merged.get(id) ?? 0) + qty);
  }
  if (merged.size > MAX_LINES) return { ok: false, error: `Up to ${MAX_LINES} different products per order.` };
  if ([...merged.values()].some((q) => q > MAX_QTY)) return { ok: false, error: `Up to ${MAX_QTY} of each product per order.` };
  return { ok: true, items: [...merged].map(([product_id, qty]) => ({ product_id, qty })) };
}

/** Who's picking up: a name and a way to reach them. */
export function cleanBuyer(raw: { name?: unknown; phone?: unknown; email?: unknown }): { ok: true; value: { name: string; phone: string | null; email: string | null } } | { ok: false; error: string } {
  const name = String(raw.name ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  if (!name) return { ok: false, error: "Add your name for the pickup." };
  const phoneRaw = String(raw.phone ?? "").trim();
  const phone = phoneRaw ? (phoneKey(phoneRaw).length === 10 ? phoneRaw.slice(0, 30) : null) : null;
  if (phoneRaw && !phone) return { ok: false, error: "Check the phone number (10 digits)." };
  const emailRaw = String(raw.email ?? "").trim().toLowerCase();
  const email = emailRaw ? (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw) && emailRaw.length <= 254 ? emailRaw : null) : null;
  if (emailRaw && !email) return { ok: false, error: "Check the email address." };
  if (!phone && !email) return { ok: false, error: "Add a phone number or email so the salon can reach you." };
  return { ok: true, value: { name, phone, email } };
}

/** Database errors from placing an order, in shopper words. */
export function orderError(message: string): string {
  const left = /Only (\d+) left of (.+)$/.exec(message);
  if (left) return Number(left[1]) === 0 ? `${left[2]} just sold out. Take it out of your bag to continue.` : `Only ${left[1]} of ${left[2]} left. Lower the quantity to continue.`;
  if (message.includes("Delivery options changed")) return "Delivery options changed. Review the items in your bag.";
  if (message.includes("Payment options changed")) return "Payment options changed. Review your checkout options.";
  if (/no longer for sale/.test(message)) return "Something in your bag isn't for sale any more. Refresh the page.";
  return "We couldn't place the order. Please try again or call the salon.";
}
