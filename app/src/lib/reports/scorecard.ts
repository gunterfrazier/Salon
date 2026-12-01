import { kpiByKey, kpiValue, targetStatus, type KpiDefinition, type KpiValue, type TargetStatus } from "./kpis";
import type { Report } from "./build";

/** The scorecard's metrics, in order, and how each reads from the shared report. */
export const SCORECARD_KEYS = ["net_sales", "completed_visits", "average_ticket", "chair_utilization", "rebooked_at_visit", "no_show_rate", "booked_online"] as const;

export interface ScoreRow {
  def: KpiDefinition;
  value: KpiValue;
  target: number | null;
  status: TargetStatus;
}

function counts(key: string, r: Report): { n: number; d?: number } {
  switch (key) {
    case "net_sales": return { n: r.money.collected };
    case "completed_visits": return { n: r.appointments.completed };
    case "average_ticket": return { n: r.money.serviceSales, d: r.appointments.completed };
    case "chair_utilization": return { n: r.utilizationMinutes.booked, d: r.utilizationMinutes.open };
    case "rebooked_at_visit": return { n: r.clients.rebooked, d: r.appointments.completed };
    case "no_show_rate": return { n: r.appointments.noShows, d: r.appointments.completed + r.appointments.noShows };
    case "booked_online": return { n: r.appointments.online, d: r.appointments.online + r.appointments.byStylist };
    default: return { n: 0, d: 0 };
  }
}

/** Every scorecard metric for a report, against the salon's targets (rates as 0–1, money in cents). */
export function scorecard(r: Report, targets: Record<string, number>): ScoreRow[] {
  return SCORECARD_KEYS.map((key) => {
    const def = kpiByKey(key)!;
    const c = counts(key, r);
    const value = kpiValue(def, c.n, c.d);
    const target = targets[key] ?? null;
    return { def, value, target, status: targetStatus(def, value, target) };
  });
}

/** A target as typed: "80" for a percent metric means 0.80; money in dollars becomes cents. */
export function parseTarget(def: KpiDefinition, raw: string): number | null | "invalid" {
  const t = raw.trim().replace(/[$,%\s]/g, "");
  if (!t) return null;
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0) return "invalid";
  if (def.unit === "percent") return n > 100 ? "invalid" : n / 100;
  if (def.unit === "money") return Math.round(n * 100);
  return n;
}
