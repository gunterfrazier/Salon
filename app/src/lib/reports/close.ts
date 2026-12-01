/** The daily close: what each payment method took in, and whether the drawer matches. */

export interface DayPayment {
  method: string;
  cents: number;
}

export interface CloseSummary {
  tenders: { method: string; cents: number; count: number }[];
  cashNet: number;
  total: number;
}

export function closeSummary(payments: DayPayment[]): CloseSummary {
  const by = new Map<string, { cents: number; count: number }>();
  for (const p of payments) {
    const t = by.get(p.method) ?? { cents: 0, count: 0 };
    t.cents += p.cents;
    t.count += 1;
    by.set(p.method, t);
  }
  const tenders = [...by].map(([method, t]) => ({ method, ...t })).sort((a, b) => b.cents - a.cents);
  return { tenders, cashNet: by.get("cash")?.cents ?? 0, total: tenders.reduce((n, t) => n + t.cents, 0) };
}

/** Counted minus what should be there (float + net cash). Positive = over. */
export const variance = (counted: number, opening: number, cashNet: number) => counted - opening - cashNet;

/** Over or short by more than a dollar needs a note. */
export const VARIANCE_NOTE_CENTS = 100;
export const needsNote = (v: number) => Math.abs(v) > VARIANCE_NOTE_CENTS;

/** "$12.50" → 1250; null when it isn't a non-negative amount. */
export function parseCents(raw: string): number | null {
  const t = raw.trim().replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}
