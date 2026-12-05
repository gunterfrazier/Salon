import type { Report } from "../reports/build";
import type { CostSummary } from "../metrics/costs";
import type { TimeSummary } from "../metrics/visit-times";
import type { QuestionStat } from "../surveys/summary";
import { EVAL_METRICS, type MetricKey } from "./catalog";

export type MetricValues = Partial<Record<MetricKey, number | null>>;

const pct = (x: number | null | undefined) => (x === null || x === undefined ? null : Math.round(x * 1000) / 10);

/** Every evaluation number from the shared report, time-in-chair and cost summaries (percent as 0–100). */
/** The stylist-section survey numbers for a set of finished surveys. */
export interface SurveyNumbers {
  count: number;
  score: number | null;
  again: number | null;
}

export function metricValues(r: Report, t: TimeSummary, c: CostSummary, sv: SurveyNumbers = { count: 0, score: null, again: null }): MetricValues {
  const done = r.appointments.completed;
  return {
    service_sales: r.money.serviceSales,
    completed_visits: done,
    average_ticket: done ? Math.round(r.money.serviceSales / done) : null,
    retail_sales: r.money.byKind.retail ?? 0,
    rebook_rate: pct(r.clients.rebookRate),
    new_clients: r.clients.new,
    no_show_rate: pct(r.appointments.noShowRate),
    client_cancel_rate: pct(r.appointments.clientCancelRate),
    tip_percent: pct(r.money.tipPercent),
    utilization: pct(r.utilization),
    chair_vs_booked: t.avgOverBooked,
    on_time_start: t.startedOnTime,
    materials_pct: c.materialsPct,
    margin: c.margin,
    client_survey_score: sv.score,
    client_book_again: sv.again,
    client_surveys: sv.count,
  };
}

/** The salon's values as a per-stylist average: totals divided among the stylists who worked. */
export function salonAverage(salon: MetricValues, stylists: number): MetricValues {
  const out: MetricValues = { ...salon };
  for (const d of EVAL_METRICS) {
    if (!("perStylist" in d && d.perStylist)) continue;
    const v = salon[d.key];
    out[d.key] = v === null || v === undefined || stylists < 1 ? null : Math.round((v / stylists) * 10) / 10;
  }
  return out;
}

/** What clients said about this stylist in the period (no client names). */
export interface Feedback {
  stats: QuestionStat[];
  comments: string[];
}

export interface Results {
  mine: MetricValues;
  salon: MetricValues;
  stylists: number;
  at: string;
  feedback?: Feedback;
}
