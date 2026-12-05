/** Warehouse rules: stock by lot, what's reserved, reorder suggestions, pick plans and parcels. */

export interface Lot { id: string; variant_id: string; lot: string; expires_on: string | null; bin: string; on_hand: number; received_at: string }

/** Oldest-expiring first (no date last), then oldest received. */
export const fefo = (a: Lot, b: Lot) => (a.expires_on ?? "9999-12-31").localeCompare(b.expires_on ?? "9999-12-31") || a.received_at.localeCompare(b.received_at);

export function addDays(day: string, n: number) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export interface StockLine { onHand: number; reserved: number; available: number; nextExpiry: string | null; shortDated: number; expired: number }

/** Per size: on hand, held for open orders, available, and stock expiring within `soonDays`. */
export function stockSummary(lots: Lot[], reserved: number, today: string, soonDays = 90): StockLine {
  const live = lots.filter((l) => l.on_hand > 0).sort(fefo);
  const onHand = live.reduce((a, l) => a + l.on_hand, 0);
  const soon = addDays(today, soonDays);
  return {
    onHand,
    reserved,
    available: onHand - reserved,
    nextExpiry: live.find((l) => l.expires_on)?.expires_on ?? null,
    shortDated: live.filter((l) => l.expires_on && l.expires_on >= today && l.expires_on <= soon).reduce((a, l) => a + l.on_hand, 0),
    expired: live.filter((l) => l.expires_on && l.expires_on < today).reduce((a, l) => a + l.on_hand, 0),
  };
}

export interface ReorderVariant { id: string; vendorId: string | null; available: number; onOrder: number; reorderPoint: number | null; reorderQty: number | null; cost: number | null }

/** What to buy, by vendor: sizes at or under their reorder point (counting what's already on order). */
export function poSuggestions(vs: ReorderVariant[]): Map<string, { variantId: string; qty: number; cost: number }[]> {
  const out = new Map<string, { variantId: string; qty: number; cost: number }[]>();
  for (const v of vs) {
    if (v.reorderPoint === null || !v.vendorId) continue;
    const position = v.available + v.onOrder;
    if (position > v.reorderPoint) continue;
    const qty = Math.max(v.reorderQty ?? 1, v.reorderPoint - position + 1);
    out.set(v.vendorId, [...(out.get(v.vendorId) ?? []), { variantId: v.id, qty, cost: v.cost ?? 0 }]);
  }
  return out;
}

/** Where to pick each line from (FEFO), as the database will take it, with any shortfall. */
export function pickPlan(lines: { variantId: string; sku: string; name: string; qty: number }[], lots: Lot[]): { sku: string; name: string; bin: string; lot: string; expires: string | null; qty: number }[] & { short?: { sku: string; qty: number }[] } {
  const plan: { sku: string; name: string; bin: string; lot: string; expires: string | null; qty: number }[] & { short?: { sku: string; qty: number }[] } = [];
  const short: { sku: string; qty: number }[] = [];
  const left = new Map(lots.map((l) => [l.id, l.on_hand]));
  for (const line of lines) {
    let need = line.qty;
    for (const lot of lots.filter((l) => l.variant_id === line.variantId).sort(fefo)) {
      const have = left.get(lot.id) ?? 0;
      if (!need || !have) continue;
      const take = Math.min(need, have);
      left.set(lot.id, have - take);
      plan.push({ sku: line.sku, name: line.name, bin: lot.bin, lot: lot.lot, expires: lot.expires_on, qty: take });
      need -= take;
    }
    if (need) short.push({ sku: line.sku, qty: need });
  }
  plan.sort((a, b) => a.bin.localeCompare(b.bin, undefined, { numeric: true }) || a.sku.localeCompare(b.sku));
  plan.short = short;
  return plan;
}

/** Parcel weight in ounces: the items plus the box (items with no weight count 8 oz). */
export function parcelOz(lines: { qty: number; weightOz: number | null }[], boxOz: number): number {
  return Math.max(1, Math.round(lines.reduce((a, l) => a + l.qty * (l.weightOz ?? 8), boxOz) * 10) / 10);
}

/** Ground services only, for orders with aerosols or flammables. */
export function isGround(carrier: string, service: string): boolean {
  const s = `${carrier} ${service}`.toLowerCase();
  return /ground|groundadvantage|parcel select|home delivery|smartpost/.test(s.replace(/\s+/g, " ")) || /groundadvantage|parcelselect/.test(s.replace(/\s+/g, ""));
}

export function cleanLotInput(r: { qty: unknown; lot?: unknown; expires?: unknown; bin?: unknown }) {
  const qty = Math.round(Number(r.qty));
  if (!Number.isFinite(qty) || qty < 0 || qty > 100000) return null;
  const expires = /^\d{4}-\d{2}-\d{2}$/.test(String(r.expires ?? "")) ? String(r.expires) : null;
  return { qty, lot: String(r.lot ?? "").trim().slice(0, 40), expires, bin: String(r.bin ?? "").trim().toUpperCase().slice(0, 20) };
}
