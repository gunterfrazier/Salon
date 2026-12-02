/**
 * One catalog of operating metrics. The Overview cards, the scorecard, reports
 * and exports all read these definitions, so a number always means the same
 * thing everywhere: what is counted (numerator), out of what (denominator),
 * which date decides the period, and whether higher or lower is better.
 */

export type DateBasis = "appointment_start" | "sale_completed" | "first_visit";
export type KpiUnit = "money" | "percent" | "count" | "hours";

export interface KpiDefinition {
  key: string;
  label: string;
  unit: KpiUnit;
  numerator: string;
  /** Absent for plain totals. */
  denominator?: string;
  dateBasis: DateBasis;
  better: "higher" | "lower";
  /** Below this many in the denominator the value is shown as "too few to tell". */
  minimumVolume?: number;
  /** Only rows old enough to have had the chance (e.g. 7 days after a visit). */
  maturityDays?: number;
}

export const KPIS = [
  { key: "net_sales", label: "Net sales", unit: "money", numerator: "Services and retail after discounts and refunds, before tax and tips", dateBasis: "sale_completed", better: "higher" },
  { key: "retail_net_sales", label: "Retail net sales", unit: "money", numerator: "Retail after discounts and refunds, before tax", dateBasis: "sale_completed", better: "higher" },
  { key: "completed_visits", label: "Completed visits", unit: "count", numerator: "Distinct checked-out appointments", dateBasis: "appointment_start", better: "higher" },
  { key: "average_ticket", label: "Average service ticket", unit: "money", numerator: "Service sales", denominator: "Completed visits", dateBasis: "appointment_start", better: "higher", minimumVolume: 10 },
  { key: "chair_utilization", label: "Chair utilization", unit: "percent", numerator: "Hands-on booked minutes", denominator: "Open salon minutes", dateBasis: "appointment_start", better: "higher", minimumVolume: 480 },
  { key: "rebooked_at_visit", label: "Rebooked at the visit", unit: "percent", numerator: "Completed visits with a later visit booked by the next day", denominator: "Completed visits", dateBasis: "appointment_start", better: "higher", minimumVolume: 10 },
  { key: "retail_attachment", label: "Retail attachment", unit: "percent", numerator: "Completed visits with a retail sale", denominator: "Completed visits", dateBasis: "appointment_start", better: "higher", minimumVolume: 10 },
  { key: "no_show_rate", label: "No-show rate", unit: "percent", numerator: "No-shows", denominator: "Completed visits plus no-shows", dateBasis: "appointment_start", better: "lower", minimumVolume: 10 },
  { key: "booked_online", label: "Booked online", unit: "percent", numerator: "Appointments booked online", denominator: "Appointments booked online or by the salon", dateBasis: "appointment_start", better: "higher", minimumVolume: 10 },
  { key: "first_return_60d", label: "60-day first return", unit: "percent", numerator: "First-time clients with a completed second visit within 60 days", denominator: "First-time clients at least 60 days past their first visit", dateBasis: "first_visit", better: "higher", minimumVolume: 10, maturityDays: 60 },
] as const satisfies readonly KpiDefinition[];

export type KpiKey = (typeof KPIS)[number]["key"];
export const kpiByKey = (k: string): KpiDefinition | undefined => (KPIS as readonly KpiDefinition[]).find((x) => x.key === k);

export type KpiValue =
  | { kind: "value"; value: number; numerator: number; denominator: number | null }
  | { kind: "too_few"; numerator: number; denominator: number }
  | { kind: "none" };

/** A metric's value with its counts; ratios refuse to show tiny or empty denominators. */
export function kpiValue(def: KpiDefinition, numerator: number, denominator?: number | null): KpiValue {
  if (!def.denominator) return { kind: "value", value: numerator, numerator, denominator: null };
  const den = denominator ?? 0;
  if (den <= 0) return { kind: "none" };
  if (def.minimumVolume && den < def.minimumVolume) return { kind: "too_few", numerator, denominator: den };
  return { kind: "value", value: numerator / den, numerator, denominator: den };
}

export type TargetStatus = "on_goal" | "below_goal" | "no_target" | "no_data";

/** Compares a value with its target, honoring whether lower is better. */
export function targetStatus(def: KpiDefinition, v: KpiValue, target: number | null | undefined): TargetStatus {
  if (v.kind !== "value") return "no_data";
  if (target === null || target === undefined) return "no_target";
  return def.better === "higher" ? (v.value >= target ? "on_goal" : "below_goal") : (v.value <= target ? "on_goal" : "below_goal");
}

/** The last date whose rows are old enough to count, for metrics that need time to mature. */
export function maturityCutoff(def: KpiDefinition, today: string): string | null {
  if (!def.maturityDays) return null;
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - def.maturityDays);
  return d.toISOString().slice(0, 10);
}
