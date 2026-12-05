"use client";

/** The supply cart, kept on this device per salon. */
export type CartItem = { variantId: string; qty: number; name?: string };
const key = (b: string) => `hv-cart:${b}`;

export function readCart(businessId: string): CartItem[] {
  try { return JSON.parse(localStorage.getItem(key(businessId)) ?? "[]") as CartItem[]; } catch { return []; }
}
export function writeCart(businessId: string, items: CartItem[]) {
  try { localStorage.setItem(key(businessId), JSON.stringify(items.filter((i) => i.qty > 0))); window.dispatchEvent(new Event("hv-cart")); } catch { /* private mode */ }
}
export function addToCart(businessId: string, variantId: string, qty: number, name?: string) {
  const items = readCart(businessId);
  const at = items.findIndex((i) => i.variantId === variantId);
  if (at >= 0) items[at].qty = Math.min(999, items[at].qty + qty);
  else items.push({ variantId, qty, name });
  writeCart(businessId, items);
}
