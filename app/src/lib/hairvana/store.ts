/**
 * Hairvana store drop-ship: salon prices (never below the minimum market
 * price), client shipping, the salon's share and monthly statements. Cents.
 */

/** The price a client pays: the salon's price, raised to the minimum market price if that went up. */
export const storePrice = (listing: number, minimum: number | null) => Math.max(listing, minimum ?? 0);

/** Checks a salon's price for a listing (dollars from a form). */
export function cleanListingPrice(input: unknown, minimum: number | null): { ok: true; cents: number } | { ok: false; error: string } {
  if (minimum === null) return { ok: false, error: "This product doesn't have a minimum market price yet, so it can't be listed." };
  const n = Number(String(input ?? "").replace(/[$,\s]/g, ""));
  if (!Number.isFinite(n) || n <= 0) return { ok: false, error: "Enter a price." };
  const cents = Math.round(n * 100);
  if (cents < minimum) return { ok: false, error: `The lowest price allowed is $${(minimum / 100).toFixed(2)}.` };
  if (cents > minimum * 5) return { ok: false, error: "That price looks too high. Check it." };
  return { ok: true, cents };
}

/** What a client pays for shipping (Hairvana's rate: flat, free over an amount). */
export const storeShipping = (subtotal: number, s: { storeShipCents: number; storeFreeOverCents: number }) =>
  s.storeFreeOverCents > 0 && subtotal >= s.storeFreeOverCents ? 0 : s.storeShipCents;

/**
 * The salon's share of a sale: what the client paid for products and shipping,
 * less the salon's wholesale cost and the real freight. Tax is withheld in full
 * (it's never part of the share). Can be negative if freight runs high.
 */
export const storeShare = (o: { subtotal: number; shipping: number; wholesale: number; freight: number }) => o.subtotal + o.shipping - o.wholesale - o.freight;

/** When a sale's share can be paid: 30 days after delivery (or 35 after shipping when delivery isn't recorded). */
export function payableOn(shippedAt: string | null, deliveredAt: string | null): string | null {
  const from = deliveredAt ?? shippedAt;
  if (!from) return null;
  const d = new Date(from);
  d.setUTCDate(d.getUTCDate() + (deliveredAt ? 30 : 35));
  return d.toISOString().slice(0, 10);
}

export interface StatementOrder {
  id: string;
  business_id: string;
  status: string;
  payment_status: string;
  payable_on: string | null;
  payout_id: string | null;
  refund_payout_id: string | null;
  share: number;
}

/**
 * Builds the next statement for each salon: shares that are due and not yet
 * paid, minus shares already paid on sales that were since refunded.
 */
export function buildStatements(orders: StatementOrder[], today: string) {
  const out = new Map<string, { add: string[]; clawback: string[]; amount: number }>();
  const bucket = (b: string) => out.get(b) ?? out.set(b, { add: [], clawback: [], amount: 0 }).get(b)!;
  for (const o of orders) {
    const refunded = o.payment_status === "refunded" || o.status === "cancelled";
    if (!o.payout_id && !refunded && o.payment_status === "paid" && o.payable_on && o.payable_on <= today) {
      const s = bucket(o.business_id); s.add.push(o.id); s.amount += o.share;
    } else if (o.payout_id && refunded && !o.refund_payout_id) {
      const s = bucket(o.business_id); s.clawback.push(o.id); s.amount -= o.share;
    }
  }
  return out;
}

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const storeCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => ALPHABET[b % ALPHABET.length]).join("");
