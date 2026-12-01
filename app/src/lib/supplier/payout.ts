/**
 * The supplier program's money rules, pure. A salon's share of an item sold
 * through the program: a base share of the program minimum price, plus a share
 * of whatever the item sold for above that minimum. Both shares come from a
 * commission version, saved with each order so later changes never rewrite
 * past payouts. Amounts are before tax and shipping.
 */

export interface CommissionVersion {
  id: string;
  /** Basis points of the program minimum (2000 = 20%). */
  baseShareBp: number;
  /** Basis points of the amount above the minimum (10000 = all of it). */
  aboveFloorBp: number;
}

export function salonShare(priceCents: number, minCents: number, v: CommissionVersion): { base: number; above: number; total: number } {
  if (!Number.isInteger(priceCents) || !Number.isInteger(minCents) || priceCents < minCents) throw new Error("Price is below the program minimum");
  const base = Math.round((minCents * v.baseShareBp) / 10000);
  const above = Math.round(((priceCents - minCents) * v.aboveFloorBp) / 10000);
  return { base, above, total: base + above };
}

/** A listing price a salon may set: at or above the program minimum. */
export function checkPrice(priceCents: number, minCents: number): string | null {
  if (!Number.isInteger(priceCents) || priceCents < 0) return "Enter a price.";
  if (priceCents < minCents) return `The program minimum is $${(minCents / 100).toFixed(2)}.`;
  return null;
}

/** The commission version in force at a moment: the latest that started on or before it. */
export function versionAt<T extends { effectiveFrom: string }>(versions: T[], at: Date): T | null {
  return [...versions].filter((v) => Date.parse(v.effectiveFrom) <= at.getTime()).sort((a, b) => Date.parse(b.effectiveFrom) - Date.parse(a.effectiveFrom))[0] ?? null;
}

export type PayoutStatus = "pending" | "payable" | "paid" | "reversed";

/** Where a payout stands from its ledger rows (oldest first): the last status, and the net amount. */
export function payoutStanding(rows: { status: PayoutStatus; amountCents: number }[]): { status: PayoutStatus | null; netCents: number } {
  if (!rows.length) return { status: null, netCents: 0 };
  const opened = rows[0].amountCents;
  const reversed = rows.filter((r) => r.status === "reversed").reduce((n, r) => n + r.amountCents, 0);
  return { status: rows.at(-1)!.status, netCents: opened + reversed };
}
