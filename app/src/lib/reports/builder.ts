/**
 * The report builder: a small, safe set of measures and groupings over
 * completed visits, so totals can't double count and every view matches the
 * main Reports page.
 */
import { wallParts, weekday } from "../time/zone";

export const MEASURES = { sales: "Service sales", visits: "Completed visits", avg: "Average ticket" } as const;
export const GROUPS = { week: "Week", month: "Month", weekday: "Day of week", category: "Service category", service: "Service", stylist: "Stylist" } as const;
export type Measure = keyof typeof MEASURES;
export type Group = keyof typeof GROUPS;

export interface BuilderConfig {
  measure: Measure;
  group: Group;
}

export function cleanConfig(raw: unknown): BuilderConfig | null {
  const r = raw as Partial<BuilderConfig> | null;
  if (!r || typeof r !== "object" || !(r.measure! in MEASURES) || !(r.group! in GROUPS)) return null;
  return { measure: r.measure as Measure, group: r.group as Group };
}

export interface BuilderVisit {
  id: string;
  start: Date;
  stylist: string;
  lines: { name: string; category: string; cents: number }[];
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Monday of the week a date falls in. */
function weekStart(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  const back = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - back);
  return d.toISOString().slice(0, 10);
}

/**
 * Rows of [label, value] for one measure by one grouping. Grouping by service
 * or category splits a visit's lines; visits are counted once per group they touch.
 */
export function runReport(visits: BuilderVisit[], c: BuilderConfig, tz: string): { label: string; value: number; sort: string }[] {
  const acc = new Map<string, { label: string; sort: string; cents: number; visits: Set<string> }>();
  const add = (key: string, label: string, sort: string, visit: string, cents: number) => {
    const a = acc.get(key) ?? { label, sort, cents: 0, visits: new Set<string>() };
    a.cents += cents;
    a.visits.add(visit);
    acc.set(key, a);
  };
  for (const v of visits) {
    const date = wallParts(v.start, tz).date;
    const total = v.lines.reduce((n, l) => n + l.cents, 0);
    if (c.group === "week") { const w = weekStart(date); add(w, `Week of ${w}`, w, v.id, total); }
    else if (c.group === "month") { const m = date.slice(0, 7); add(m, m, m, v.id, total); }
    else if (c.group === "weekday") { const d = weekday(date); add(String(d), DAYS[d], String((d + 6) % 7), v.id, total); }
    else if (c.group === "stylist") add(v.stylist, v.stylist, v.stylist, v.id, total);
    else for (const l of v.lines) { const k = c.group === "service" ? l.name : l.category; add(k, k, k, v.id, l.cents); }
  }
  const rows = [...acc.values()].map((a) => ({
    label: a.label,
    sort: a.sort,
    value: c.measure === "sales" ? a.cents : c.measure === "visits" ? a.visits.size : a.visits.size ? Math.round(a.cents / a.visits.size) : 0,
  }));
  const timeLike = c.group === "week" || c.group === "month" || c.group === "weekday";
  return rows.sort((a, b) => (timeLike ? a.sort.localeCompare(b.sort) : b.value - a.value || a.label.localeCompare(b.label)));
}
