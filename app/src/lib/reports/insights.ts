/**
 * Client insights: who's active, how first-time clients come back, and
 * follow-up lists. Pure, from one row per completed visit.
 */
import { addDays } from "../time/zone";

export interface VisitRow {
  clientId: string;
  /** Salon date of the completed visit. */
  date: string;
  cents: number;
}

export interface ClientInfo {
  id: string;
  name: string;
  /** Next booked visit (salon date), if any. */
  next: string | null;
  canText: boolean;
  canEmail: boolean;
}

export interface Insights {
  active: number;
  firstVisits: number;
  /** First-time clients from the range whose first visit is at least 60 days old. */
  cohort: { mature: number; back30: number; back60: number };
  segments: { key: SegmentKey; label: string; hint: string; clients: ClientInfo[] }[];
}

export type SegmentKey = "first_no_next" | "lapsed" | "top";

/**
 * visits: every completed visit (all time) for the salon.
 * Range [from, to] decides "first visits" and the cohort; today decides maturity and lapsing.
 */
export function buildInsights(visits: VisitRow[], clients: Map<string, ClientInfo>, from: string, to: string, today: string): Insights {
  const byClient = new Map<string, VisitRow[]>();
  for (const v of visits) {
    const list = byClient.get(v.clientId) ?? [];
    list.push(v);
    byClient.set(v.clientId, list);
  }
  for (const list of byClient.values()) list.sort((a, b) => a.date.localeCompare(b.date));

  const since90 = addDays(today, -90);
  const active = [...byClient.values()].filter((l) => l.at(-1)!.date >= since90).length;

  const firsts = [...byClient].filter(([, l]) => l[0].date >= from && l[0].date <= to);
  const matureCut = addDays(today, -60);
  const mature = firsts.filter(([, l]) => l[0].date <= matureCut);
  const backWithin = (l: VisitRow[], days: number) => l.length > 1 && l[1].date <= addDays(l[0].date, days);
  const cohort = { mature: mature.length, back30: mature.filter(([, l]) => backWithin(l, 30)).length, back60: mature.filter(([, l]) => backWithin(l, 60)).length };

  const info = (id: string) => clients.get(id);
  const firstNoNext = firsts.filter(([id, l]) => l.length === 1 && !info(id)?.next).map(([id]) => info(id)).filter((c): c is ClientInfo => !!c);
  const lapsed = [...byClient].filter(([id, l]) => l.at(-1)!.date < since90 && l.at(-1)!.date >= addDays(today, -365) && !info(id)?.next).map(([id]) => info(id)).filter((c): c is ClientInfo => !!c);
  const spend = [...byClient].map(([id, l]) => ({ id, cents: l.filter((v) => v.date >= addDays(today, -365)).reduce((n, v) => n + v.cents, 0) })).filter((x) => x.cents > 0).sort((a, b) => b.cents - a.cents);
  const top = spend.slice(0, Math.max(1, Math.ceil(spend.length * 0.1))).map((x) => info(x.id)).filter((c): c is ClientInfo => !!c);

  return {
    active,
    firstVisits: firsts.length,
    cohort,
    segments: [
      { key: "first_no_next", label: "First visit, no next booking", hint: "New clients from this period who haven't booked again.", clients: firstNoNext },
      { key: "lapsed", label: "Lapsed", hint: "Last visit 3–12 months ago and nothing booked.", clients: lapsed },
      { key: "top", label: "Top clients", hint: "The top 10% by service spend over the last year.", clients: spend.length ? top : [] },
    ],
  };
}
