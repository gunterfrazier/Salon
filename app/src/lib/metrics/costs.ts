/**
 * What each visit cost the salon: labor (what the stylist is paid for it) and
 * materials (color and product used), against the service revenue.
 *
 * - Labor: commission stylists cost their commission share of the service
 *   revenue; hourly stylists their rate for the time in chair (the booked
 *   time when the visit wasn't timed); hourly + commission, both. Booth
 *   renters (and team members with no pay set) cost the salon nothing per
 *   visit. Tips aren't a salon cost: they pass through to the stylist.
 * - Materials: color and product logged to the visit at cost; otherwise the
 *   services' standard materials cost from the menu.
 */

export interface PayInfo {
  payType: string;
  commissionPct: number | null;
  hourlyCents: number | null;
}

export interface CostInput {
  revenueCents: number;
  /** Minutes the stylist spent: time in chair, or the booked time. */
  minutes: number;
  pay: PayInfo | null;
  /** Color and product logged to this visit, at cost (null when nothing was logged). */
  loggedMaterialsCents: number | null;
  /** The services' standard materials cost. */
  standardMaterialsCents: number;
}

export interface VisitCost {
  revenueCents: number;
  laborCents: number;
  materialsCents: number;
  materialsFrom: "logged" | "standard";
  profitCents: number;
}

export function visitCost(c: CostInput): VisitCost {
  const p = c.pay;
  const commission = p && (p.payType === "commission" || p.payType === "hourly_commission") ? (c.revenueCents * (p.commissionPct ?? 0)) / 100 : 0;
  const hourly = p && (p.payType === "hourly" || p.payType === "hourly_commission") ? ((p.hourlyCents ?? 0) * c.minutes) / 60 : 0;
  const laborCents = Math.round(commission + hourly);
  const logged = c.loggedMaterialsCents !== null;
  const materialsCents = Math.round(logged ? c.loggedMaterialsCents! : c.standardMaterialsCents);
  return { revenueCents: c.revenueCents, laborCents, materialsCents, materialsFrom: logged ? "logged" : "standard", profitCents: c.revenueCents - laborCents - materialsCents };
}

export interface CostSummary {
  visits: number;
  revenueCents: number;
  laborCents: number;
  materialsCents: number;
  profitCents: number;
  /** Profit as a share of revenue, 0–100 (null with no revenue). */
  margin: number | null;
  /** Labor and materials as shares of revenue. */
  laborPct: number | null;
  materialsPct: number | null;
  perVisit: { revenueCents: number; laborCents: number; materialsCents: number; profitCents: number } | null;
  /** Visits whose materials came from logged usage. */
  loggedVisits: number;
}

const share = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 1000) / 10 : null);

export function summarizeCosts(costs: VisitCost[]): CostSummary {
  const sum = (k: keyof Omit<VisitCost, "materialsFrom">) => costs.reduce((a, c) => a + c[k], 0);
  const revenueCents = sum("revenueCents");
  const laborCents = sum("laborCents");
  const materialsCents = sum("materialsCents");
  const profitCents = sum("profitCents");
  const n = costs.length;
  return {
    visits: n,
    revenueCents,
    laborCents,
    materialsCents,
    profitCents,
    margin: share(profitCents, revenueCents),
    laborPct: share(laborCents, revenueCents),
    materialsPct: share(materialsCents, revenueCents),
    perVisit: n ? { revenueCents: Math.round(revenueCents / n), laborCents: Math.round(laborCents / n), materialsCents: Math.round(materialsCents / n), profitCents: Math.round(profitCents / n) } : null,
    loggedVisits: costs.filter((c) => c.materialsFrom === "logged").length,
  };
}

/** Summaries per group, highest revenue first. */
export function groupCosts<T>(items: T[], key: (t: T) => string, cost: (t: T) => VisitCost): { key: string; summary: CostSummary }[] {
  const groups = new Map<string, VisitCost[]>();
  for (const it of items) {
    const k = key(it);
    groups.set(k, [...(groups.get(k) ?? []), cost(it)]);
  }
  return [...groups.entries()].map(([k, cs]) => ({ key: k, summary: summarizeCosts(cs) })).sort((a, b) => b.summary.revenueCents - a.summary.revenueCents);
}
