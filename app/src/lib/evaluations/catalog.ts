/**
 * Performance evaluations: which numbers can go on one, the starting
 * templates, how a stylist's number compares with the salon average, a goal
 * or a benchmark, and cleaning what a manager types.
 */

export type MetricUnit = "money" | "count" | "percent" | "minutes" | "score";

export interface MetricDef {
  key: string;
  label: string;
  unit: MetricUnit;
  better: "higher" | "lower";
  /** A total (not a rate): the salon average is per stylist. */
  perStylist?: boolean;
  help: string;
}

export const EVAL_METRICS = [
  { key: "service_sales", label: "Service sales", unit: "money", better: "higher", perStylist: true, help: "Services paid for at their visits" },
  { key: "completed_visits", label: "Completed visits", unit: "count", better: "higher", perStylist: true, help: "Checked-out appointments" },
  { key: "average_ticket", label: "Average service ticket", unit: "money", better: "higher", help: "Service sales per visit" },
  { key: "retail_sales", label: "Retail sales", unit: "money", better: "higher", perStylist: true, help: "Retail paid at their visits" },
  { key: "rebook_rate", label: "Rebooked at the visit", unit: "percent", better: "higher", help: "Visits with the next one booked by the next day" },
  { key: "new_clients", label: "New clients", unit: "count", better: "higher", perStylist: true, help: "First-time clients served" },
  { key: "no_show_rate", label: "No-show rate", unit: "percent", better: "lower", help: "No-shows out of visits plus no-shows" },
  { key: "client_cancel_rate", label: "Client cancellations", unit: "percent", better: "lower", help: "Appointments the client cancelled" },
  { key: "tip_percent", label: "Tips", unit: "percent", better: "higher", help: "Tips as a share of service sales" },
  { key: "utilization", label: "Chair utilization", unit: "percent", better: "higher", help: "Hands-on booked time out of open hours" },
  { key: "chair_vs_booked", label: "Time over booked", unit: "minutes", better: "lower", help: "Average minutes in the chair beyond the time booked" },
  { key: "on_time_start", label: "Started on time", unit: "percent", better: "higher", help: "Visits started within 5 minutes of the appointment" },
  { key: "materials_pct", label: "Materials cost", unit: "percent", better: "lower", help: "Color and product used, out of service revenue" },
  { key: "margin", label: "Margin after labor and materials", unit: "percent", better: "higher", help: "What's left of service revenue" },
  { key: "client_survey_score", label: "Client survey score", unit: "score", better: "higher", help: "Clients' overall rating of their stylist, 1–5" },
  { key: "client_book_again", label: "Clients who'd book again", unit: "percent", better: "higher", help: "Survey: would definitely or probably book with them again" },
  { key: "client_surveys", label: "Client surveys finished", unit: "count", better: "higher", perStylist: true, help: "Surveys clients finished about their visits" },
] as const satisfies readonly MetricDef[];

export type MetricKey = (typeof EVAL_METRICS)[number]["key"];
export const metricDef = (k: string): MetricDef | undefined => (EVAL_METRICS as readonly MetricDef[]).find((m) => m.key === k);

export type Kind = "new_hire" | "annual" | "merit" | "custom";
export const KINDS: { key: Kind; label: string }[] = [
  { key: "new_hire", label: "New hire" },
  { key: "annual", label: "Annual appraisal" },
  { key: "merit", label: "Merit increase" },
  { key: "custom", label: "Other" },
];
export const kindLabel = (k: string) => KINDS.find((x) => x.key === k)?.label ?? "Evaluation";

export interface Compare {
  salon: boolean;
  goal: boolean;
  benchmark: boolean;
}

/** A number on the evaluation, with its goal and benchmark (percent as 0–100, money in cents). */
export interface TemplateMetric {
  key: MetricKey;
  goal: number | null;
  benchmark: number | null;
}

export interface RatingItem {
  label: string;
  help: string;
}

export interface TemplateInput {
  name: string;
  kind: Kind;
  periodDays: number;
  compare: Compare;
  metrics: TemplateMetric[];
  ratings: RatingItem[];
  merit: boolean;
}

export const SCALE = [
  { score: 1, label: "Needs improvement" },
  { score: 2, label: "Developing" },
  { score: 3, label: "Meets expectations" },
  { score: 4, label: "Exceeds expectations" },
  { score: 5, label: "Outstanding" },
] as const;
export const scaleLabel = (n: number | null | undefined) => SCALE.find((s) => s.score === n)?.label ?? "Not rated";

const m = (key: MetricKey): TemplateMetric => ({ key, goal: null, benchmark: null });
const r = (label: string, help: string): RatingItem => ({ label, help });

/** What a salon starts with; each can be changed or copied. */
export const DEFAULT_TEMPLATES: TemplateInput[] = [
  {
    name: "New hire (90 days)",
    kind: "new_hire",
    periodDays: 90,
    compare: { salon: true, goal: true, benchmark: false },
    metrics: ["completed_visits", "average_ticket", "rebook_rate", "new_clients", "chair_vs_booked", "on_time_start", "client_survey_score"].map((k) => m(k as MetricKey)),
    ratings: [
      r("Technical skill", "Cuts, color and finishing to salon standard"),
      r("Client care", "Consultation, comfort and follow-through"),
      r("Salon standards", "Sanitation, station, dress code and procedures"),
      r("Reliability", "On time, ready, and keeps the schedule"),
      r("Teamwork", "Helps others and communicates well"),
      r("Willingness to learn", "Takes feedback and seeks education"),
    ],
    merit: false,
  },
  {
    name: "Annual appraisal",
    kind: "annual",
    periodDays: 365,
    compare: { salon: true, goal: true, benchmark: true },
    metrics: ["service_sales", "completed_visits", "average_ticket", "retail_sales", "rebook_rate", "new_clients", "no_show_rate", "utilization", "chair_vs_booked", "client_survey_score", "client_book_again"].map((k) => m(k as MetricKey)),
    ratings: [
      r("Technical skill", "Quality and consistency of the work"),
      r("Client care and consultation", "Understands what clients want and delivers it"),
      r("Rebooking and recommendations", "Books the next visit and suggests home care"),
      r("Professionalism", "Attitude, reliability and salon standards"),
      r("Teamwork", "Supports the team and the front desk"),
      r("Growth and education", "Learns new skills and shares them"),
    ],
    merit: false,
  },
  {
    name: "Merit increase",
    kind: "merit",
    periodDays: 365,
    compare: { salon: true, goal: true, benchmark: true },
    metrics: ["service_sales", "average_ticket", "rebook_rate", "retail_sales", "utilization", "margin", "client_survey_score", "client_book_again"].map((k) => m(k as MetricKey)),
    ratings: [
      r("Overall performance", "Results across the year"),
      r("Client loyalty", "Keeps and grows a returning book"),
      r("Productivity", "Uses booked time well and keeps the book full"),
      r("Leadership and teamwork", "Helps the salon beyond their own chair"),
      r("Professional growth", "New skills, certifications and education"),
    ],
    merit: true,
  },
];

export type Verdict = "ahead" | "even" | "behind";

/** How a stylist's number stands against another (honoring whether lower is better). */
export function verdict(def: Pick<MetricDef, "better" | "unit">, mine: number | null | undefined, other: number | null | undefined): Verdict | null {
  if (mine === null || mine === undefined || other === null || other === undefined) return null;
  const close = def.unit === "money" ? Math.max(100, Math.abs(other) * 0.02) : def.unit === "count" ? 0.5 : def.unit === "score" ? 0.1 : 1;
  if (Math.abs(mine - other) < close) return "even";
  const better = def.better === "higher" ? mine > other : mine < other;
  return better ? "ahead" : "behind";
}

/** Average of the 1–5 scores given (null when none). */
export function overall(ratings: { score: number | null }[]): number | null {
  const s = ratings.map((x) => x.score).filter((x): x is number => typeof x === "number" && x >= 1 && x <= 5);
  return s.length ? Math.round((s.reduce((a, b) => a + b, 0) / s.length) * 10) / 10 : null;
}

export function fmtMetric(unit: MetricUnit, v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  if (unit === "money") return "$" + Math.round(v / 100).toLocaleString("en-US");
  if (unit === "percent") return `${Math.round(v * 10) / 10}%`;
  if (unit === "minutes") return `${v > 0 ? "+" : ""}${Math.round(v)} min`;
  if (unit === "score") return `${Math.round(v * 10) / 10} / 5`;
  return Math.round(v * 10) / 10 + "";
}

/** A goal or benchmark as typed: dollars for money, 0–100 for percent. Blank is none. */
export function parseTarget(unit: MetricUnit, raw: string | number | null | undefined): number | null | "invalid" {
  if (raw === null || raw === undefined) return null;
  const t = String(raw).trim().replace(/[$,%\s]/g, "").replace(/min$/i, "");
  if (!t) return null;
  const n = Number(t);
  if (!Number.isFinite(n)) return "invalid";
  if (unit === "money") return n < 0 ? "invalid" : Math.round(n * 100);
  if (unit === "percent") return n < 0 || n > 100 ? "invalid" : n;
  if (unit === "count") return n < 0 ? "invalid" : n;
  if (unit === "score") return n < 1 || n > 5 ? "invalid" : n;
  return n;
}

/** A goal or benchmark shown back for editing. */
export const targetText = (unit: MetricUnit, v: number | null) => (v === null ? "" : unit === "money" ? String(v / 100) : String(v));

const clip = (s: unknown, n: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function cleanMetrics(raw: unknown): TemplateMetric[] {
  const seen = new Set<string>();
  const out: TemplateMetric[] = [];
  for (const x of Array.isArray(raw) ? raw : []) {
    const key = (x as { key?: string })?.key;
    if (!key || !metricDef(key) || seen.has(key)) continue;
    seen.add(key);
    out.push({ key: key as MetricKey, goal: num((x as TemplateMetric).goal), benchmark: num((x as TemplateMetric).benchmark) });
  }
  return out;
}

export function cleanCompare(raw: unknown): Compare {
  const c = (raw ?? {}) as Partial<Compare>;
  return { salon: c.salon !== false, goal: c.goal !== false, benchmark: c.benchmark === true };
}

export function cleanRatings(raw: unknown): RatingItem[] {
  return (Array.isArray(raw) ? raw : []).map((x) => ({ label: clip((x as RatingItem)?.label, 60), help: clip((x as RatingItem)?.help, 160) })).filter((x) => x.label).slice(0, 15);
}

export function cleanTemplate(raw: Partial<TemplateInput>): { ok: true; value: TemplateInput } | { ok: false; error: string } {
  const name = clip(raw.name, 80);
  if (!name) return { ok: false, error: "Give the template a name." };
  const kind = KINDS.some((k) => k.key === raw.kind) ? (raw.kind as Kind) : "custom";
  const periodDays = Math.round(Number(raw.periodDays));
  if (!Number.isFinite(periodDays) || periodDays < 7 || periodDays > 730) return { ok: false, error: "The review period should be between 7 and 730 days." };
  const metrics = cleanMetrics(raw.metrics);
  const ratings = cleanRatings(raw.ratings);
  if (!metrics.length && !ratings.length) return { ok: false, error: "Add at least one number or one rated item." };
  return { ok: true, value: { name, kind, periodDays, compare: cleanCompare(raw.compare), metrics, ratings, merit: raw.merit === true } };
}

export interface RatingEntry extends RatingItem {
  score: number | null;
  note: string;
}

export interface EvaluationInput {
  title: string;
  periodFrom: string;
  periodTo: string;
  compare: Compare;
  metrics: TemplateMetric[];
  ratings: RatingEntry[];
  strengths: string;
  improvements: string;
  nextGoals: string;
  meritPct: string | number | null;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const long = (s: unknown) => String(s ?? "").trim().slice(0, 4000);

export function cleanEvaluation(raw: Partial<EvaluationInput>, merit: boolean) {
  const title = clip(raw.title, 120);
  if (!title) return { ok: false as const, error: "Give the evaluation a title." };
  if (!DATE.test(raw.periodFrom ?? "") || !DATE.test(raw.periodTo ?? "") || raw.periodFrom! > raw.periodTo!) return { ok: false as const, error: "Pick the review period: a start date on or before the end date." };
  const ratings = (Array.isArray(raw.ratings) ? raw.ratings : []).map((x) => {
    const s = Number(x?.score);
    return { label: clip(x?.label, 60), help: clip(x?.help, 160), score: Number.isInteger(s) && s >= 1 && s <= 5 ? s : null, note: long(x?.note).slice(0, 1000) };
  }).filter((x) => x.label).slice(0, 15);
  let meritPct: number | null = null;
  if (merit && raw.meritPct !== null && raw.meritPct !== undefined && String(raw.meritPct).trim() !== "") {
    const n = Number(String(raw.meritPct).replace(/[%\s]/g, ""));
    if (!Number.isFinite(n) || n < 0 || n > 100) return { ok: false as const, error: "Enter the merit increase as a percent, like 3 or 4.5." };
    meritPct = Math.round(n * 100) / 100;
  }
  return {
    ok: true as const,
    value: {
      title,
      period_from: raw.periodFrom!,
      period_to: raw.periodTo!,
      compare: cleanCompare(raw.compare),
      metrics: cleanMetrics(raw.metrics),
      ratings,
      strengths: long(raw.strengths),
      improvements: long(raw.improvements),
      next_goals: long(raw.nextGoals),
      merit_pct: meritPct,
    },
  };
}

/** Everything a manager must do before signing: every item rated. */
export function readyToSign(ratings: { label: string; score: number | null }[]): string | null {
  const missing = ratings.filter((x) => x.score === null).map((x) => x.label);
  return missing.length ? `Rate every item first: ${missing.slice(0, 3).join(", ")}${missing.length > 3 ? "…" : ""}.` : null;
}
