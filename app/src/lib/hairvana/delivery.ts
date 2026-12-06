/** Local delivery, returns and credits: next delivery day, stop order, return rules. */

export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** The next delivery day for a route, from a local date and time ("2026-12-05", "14:30"). Orders after the cut-off go on the following run. */
export function nextDeliveryDay(weekdays: number[], cutoff: string, today: string, now: string): string | null {
  const days = weekdays.filter((d) => d >= 0 && d <= 6);
  if (!days.length) return null;
  for (let i = 0; i < 14; i++) {
    const d = new Date(`${today}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i);
    if (!days.includes(d.getUTCDay())) continue;
    if (i === 0 && now >= cutoff) continue;
    return d.toISOString().slice(0, 10);
  }
  return null;
}

export interface Stop { id: string; lat: number | null; lng: number | null; fixed: number }

const km = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};

/**
 * Stop order for a run: stops with a set stop number go in that order first;
 * the rest follow nearest-next from the last one (or the warehouse). Stops
 * without a location go last.
 */
export function orderStops<T extends Stop>(stops: T[], start: { lat: number; lng: number } | null): T[] {
  const fixed = stops.filter((s) => s.fixed > 0).sort((a, b) => a.fixed - b.fixed);
  const located = stops.filter((s) => !s.fixed && s.lat !== null && s.lng !== null);
  const unknown = stops.filter((s) => !s.fixed && (s.lat === null || s.lng === null));
  const out = [...fixed];
  let at = [...fixed].reverse().find((s) => s.lat !== null)
    ? { lat: [...fixed].reverse().find((s) => s.lat !== null)!.lat!, lng: [...fixed].reverse().find((s) => s.lat !== null)!.lng! }
    : start;
  const left = [...located];
  while (left.length) {
    let best = 0;
    if (at) {
      let bestD = Infinity;
      left.forEach((s, i) => { const d = km(at!, { lat: s.lat!, lng: s.lng! }); if (d < bestD) { bestD = d; best = i; } });
    }
    const [s] = left.splice(best, 1);
    out.push(s);
    at = { lat: s.lat!, lng: s.lng! };
  }
  return [...out, ...unknown];
}

export const RETURN_REASONS = [
  { key: "damaged", label: "Arrived damaged", sendBack: false },
  { key: "wrong_item", label: "Wrong item", sendBack: true },
  { key: "missing", label: "Missing from the box", sendBack: false },
  { key: "defective", label: "Doesn't work or is defective", sendBack: true },
  { key: "not_needed", label: "Don't need it (unopened)", sendBack: true },
  { key: "other", label: "Something else", sendBack: true },
] as const;
export const reasonLabel = (k: string) => RETURN_REASONS.find((r) => r.key === k)?.label ?? "Other";
export const RETURN_DAYS = 30;

/** Can this order still be reported? (Within 30 days of delivery, or any time while it's on the way.) */
export function canReport(o: { status: string; delivered_at: string | null; shipped_at: string | null }, now = new Date()): boolean {
  if (!["shipped", "delivered", "ready_for_pickup"].includes(o.status)) return false;
  const from = o.delivered_at ?? o.shipped_at;
  if (!from) return true;
  return now.getTime() - new Date(from).getTime() <= RETURN_DAYS * 86_400_000;
}

/** Checks a return request against the order: real lines, sensible quantities. */
export function cleanReturn(input: { reason: unknown; lines: { orderLineId: string; qty: number }[]; note?: unknown }, orderLines: { id: string; qty: number; alreadyReturned: number }[]) {
  const reason = RETURN_REASONS.find((r) => r.key === input.reason);
  if (!reason) return { ok: false as const, error: "Pick what went wrong." };
  const byId = new Map(orderLines.map((l) => [l.id, l]));
  const lines = [];
  for (const l of input.lines) {
    const ol = byId.get(l.orderLineId);
    const qty = Math.round(Number(l.qty));
    if (!ol || !qty) continue;
    if (qty < 1 || qty > ol.qty - ol.alreadyReturned) return { ok: false as const, error: "One of the quantities is more than you can return." };
    lines.push({ order_line_id: l.orderLineId, qty });
  }
  if (!lines.length) return { ok: false as const, error: "Pick the items and how many." };
  return { ok: true as const, value: { reason: reason.key, send_back: reason.sendBack, lines, salon_note: String(input.note ?? "").trim().slice(0, 1000) } };
}

/** How much credit to use on an order (all of it, up to the order total). */
export const creditToUse = (available: number, total: number) => Math.max(0, Math.min(available, total));
