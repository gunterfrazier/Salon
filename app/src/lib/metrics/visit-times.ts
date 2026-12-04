/**
 * Time in chair: how long clients wait and how long their visits take,
 * compared with the time booked. All times in minutes.
 *
 * - waitPastAppt: from the later of their appointment time and their arrival
 *   to the start of service (an early arrival isn't waiting on the salon).
 * - waitFromArrival: from arrival to the start of service.
 * - chair: from the start of service to checkout.
 * - apptToCheckout: from their appointment time to checkout.
 * - total: from arrival to checkout.
 * - booked: the length of the appointment as booked.
 */

export interface VisitRow {
  id: string;
  businessId: string;
  staffId: string;
  startAt: string;
  endAt: string;
  arrivedAt: string | null;
  startedAt: string | null;
  checkedOutAt: string | null;
  /** Names of the services performed (names, so the same service matches across locations). */
  services: string[];
}

export interface VisitTimes {
  booked: number;
  waitPastAppt: number | null;
  waitFromArrival: number | null;
  chair: number | null;
  apptToCheckout: number | null;
  total: number | null;
}

const mins = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 60000;
/** Gaps over 12 hours are almost always a missed tap (checked out the next day); left out. */
const sane = (m: number | null) => (m === null || !Number.isFinite(m) || m < 0 || m > 720 ? null : m);

export function visitTimes(v: VisitRow): VisitTimes {
  const booked = Math.max(0, mins(v.startAt, v.endAt));
  const waitFrom = v.startedAt ? (v.arrivedAt && Date.parse(v.arrivedAt) > Date.parse(v.startAt) ? v.arrivedAt : v.startAt) : null;
  return {
    booked,
    waitPastAppt: waitFrom && v.startedAt ? sane(Math.max(0, mins(waitFrom, v.startedAt))) : null,
    waitFromArrival: v.arrivedAt && v.startedAt ? sane(mins(v.arrivedAt, v.startedAt)) : null,
    chair: v.startedAt && v.checkedOutAt ? sane(mins(v.startedAt, v.checkedOutAt)) : null,
    apptToCheckout: v.checkedOutAt ? sane(mins(v.startAt, v.checkedOutAt)) : null,
    total: v.arrivedAt && v.checkedOutAt ? sane(mins(v.arrivedAt, v.checkedOutAt)) : null,
  };
}

export interface TimeSummary {
  visits: number;
  /** Visits with a start and a checkout time (the ones chair time is averaged over). */
  timed: number;
  avgBooked: number | null;
  avgWaitPastAppt: number | null;
  avgWaitFromArrival: number | null;
  avgChair: number | null;
  avgApptToCheckout: number | null;
  avgTotal: number | null;
  /** Average chair time minus booked time, over timed visits (positive = running long). */
  avgOverBooked: number | null;
  /** Share of timed visits finished within the booked time, 0–100. */
  withinBooked: number | null;
  /** Share of started visits that began within 5 minutes of the appointment time, 0–100. */
  startedOnTime: number | null;
}

const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);
const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : null);

export function summarizeTimes(rows: VisitRow[]): TimeSummary {
  const t = rows.map(visitTimes);
  const timed = rows.map((r, i) => ({ r, t: t[i] })).filter((x) => x.t.chair !== null);
  const started = t.filter((x) => x.waitPastAppt !== null);
  const pick = (k: keyof VisitTimes) => t.map((x) => x[k]).filter((x): x is number => x !== null);
  return {
    visits: rows.length,
    timed: timed.length,
    avgBooked: avg(t.map((x) => x.booked)),
    avgWaitPastAppt: avg(pick("waitPastAppt")),
    avgWaitFromArrival: avg(pick("waitFromArrival")),
    avgChair: avg(pick("chair")),
    avgApptToCheckout: avg(pick("apptToCheckout")),
    avgTotal: avg(pick("total")),
    avgOverBooked: avg(timed.map((x) => x.t.chair! - x.t.booked)),
    withinBooked: pct(timed.filter((x) => x.t.chair! <= x.t.booked + 0.5).length, timed.length),
    startedOnTime: pct(started.filter((x) => x.waitPastAppt! <= 5).length, started.length),
  };
}

export interface TimeFilter {
  staffId?: string | null;
  /** Visits that included every one of these services (by name). */
  services?: string[];
}

export function filterVisits(rows: VisitRow[], f: TimeFilter): VisitRow[] {
  return rows.filter((r) => (!f.staffId || r.staffId === f.staffId) && (f.services ?? []).every((s) => r.services.includes(s)));
}

/** Summaries per group (stylist, or the services performed together), busiest first. */
export function groupTimes(rows: VisitRow[], key: (r: VisitRow) => string): { key: string; summary: TimeSummary }[] {
  const groups = new Map<string, VisitRow[]>();
  for (const r of rows) {
    const k = key(r);
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  return [...groups.entries()].map(([k, rs]) => ({ key: k, summary: summarizeTimes(rs) })).sort((a, b) => b.summary.visits - a.summary.visits);
}

/** "1 hr 5 min", "45 min", "-8 min". */
export function fmtMinutes(m: number | null, signed = false): string {
  if (m === null) return "—";
  const r = Math.round(m);
  const sign = signed && r > 0 ? "+" : r < 0 ? "−" : "";
  const a = Math.abs(r);
  const s = a >= 60 ? `${Math.floor(a / 60)} hr${a % 60 ? ` ${a % 60} min` : ""}` : `${a} min`;
  return sign + s;
}
