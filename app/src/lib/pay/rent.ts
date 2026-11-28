/**
 * Booth rent due dates, the running balance, and when to send reminders.
 * Dates are salon dates ("YYYY-MM-DD"); money in cents.
 */
import { addDays, weekday } from "../time/zone";

export interface RentPlan {
  cents: number;
  period: "week" | "month";
  /** Weekly: weekday (0 = Sunday). Monthly: day of month (1–28). Null: Monday / the 1st. */
  dueDay: number | null;
  /** First day rent is owed. */
  since: string;
}

export interface RentSettings {
  /** Send reminders at all. */
  on: boolean;
  /** Days before the due date to remind (0 = no heads-up). */
  daysBefore: number;
  /** While past due, remind every this many days (0 = once). */
  pastDueEvery: number;
  /** Tell the owner too when rent is past due. */
  tellOwner: boolean;
}

export const DEFAULT_RENT: RentSettings = { on: false, daysBefore: 2, pastDueEvery: 3, tellOwner: true };

export function cleanRentSettings(raw: unknown): RentSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const int = (v: unknown, lo: number, hi: number, d: number) => (Number.isInteger(v) ? Math.min(hi, Math.max(lo, v as number)) : d);
  return {
    on: typeof r.on === "boolean" ? r.on : DEFAULT_RENT.on,
    daysBefore: int(r.daysBefore, 0, 14, DEFAULT_RENT.daysBefore),
    pastDueEvery: int(r.pastDueEvery, 0, 30, DEFAULT_RENT.pastDueEvery),
    tellOwner: typeof r.tellOwner === "boolean" ? r.tellOwner : DEFAULT_RENT.tellOwner,
  };
}

const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** The first due date on or after a date. */
export function nextDueOnOrAfter(p: Pick<RentPlan, "period" | "dueDay">, date: string): string {
  if (p.period === "week") {
    const want = p.dueDay ?? 1;
    return addDays(date, (want - weekday(date) + 7) % 7);
  }
  const day = Math.min(Math.max(p.dueDay ?? 1, 1), 28);
  const [y, m, d] = date.split("-").map(Number);
  const pad = (n: number) => String(n).padStart(2, "0");
  if (d <= day) return `${y}-${pad(m)}-${pad(day)}`;
  return m === 12 ? `${y + 1}-01-${pad(day)}` : `${y}-${pad(m + 1)}-${pad(day)}`;
}

/** Every due date from `since` through `until` (inclusive). */
export function dueDates(p: RentPlan, until: string): string[] {
  const out: string[] = [];
  let d = nextDueOnOrAfter(p, p.since);
  for (let i = 0; d <= until && i < 1000; i++) {
    out.push(d);
    d = nextDueOnOrAfter(p, addDays(d, 1));
  }
  return out;
}

export interface RentStatus {
  /** Rent charged on due dates up to today. */
  charged: number;
  paid: number;
  /** charged − paid (negative: paid ahead). */
  balance: number;
  /** Next due date after today (or today, if due today). */
  nextDue: string;
  /** Most recent due date on or before today, if any. */
  lastDue: string | null;
  /** Days since rent first went unpaid (0 when not past due). */
  daysLate: number;
}

/** Where a renter stands today: charged on each due date since they started, minus what they've paid. */
export function rentStatus(p: RentPlan, paidSince: number, today: string): RentStatus {
  const dates = p.cents > 0 && p.since <= today ? dueDates(p, today) : [];
  const charged = dates.length * p.cents;
  const balance = charged - paidSince;
  const nextDue = nextDueOnOrAfter(p, today);
  const lastDue = dates.at(-1) ?? null;
  // Late since the earliest due date whose rent isn't covered yet.
  let daysLate = 0;
  if (balance > 0 && dates.length) {
    const covered = Math.floor(paidSince / p.cents);
    const firstUnpaid = dates[Math.min(covered, dates.length - 1)];
    daysLate = Math.max(0, daysBetween(firstUnpaid, today));
  }
  return { charged, paid: paidSince, balance, nextDue, lastDue, daysLate };
}

export type RentReminder = { kind: "upcoming"; due: string; cents: number } | { kind: "pastDue"; cents: number; daysLate: number };

/** Which reminder (if any) goes out today. Due today counts as upcoming, not late. */
export function reminderToday(p: RentPlan, s: RentSettings, status: RentStatus, today: string): RentReminder | null {
  if (!s.on || p.cents <= 0 || p.since > today) return null;
  if (status.balance > 0 && status.daysLate > 0) {
    const every = s.pastDueEvery;
    if (status.daysLate === 1 || (every > 0 && (status.daysLate - 1) % every === 0)) return { kind: "pastDue", cents: status.balance, daysLate: status.daysLate };
    return null;
  }
  const ahead = daysBetween(today, status.nextDue);
  if (s.daysBefore > 0 && ahead === s.daysBefore) {
    // Paid ahead for that one already? No heads-up.
    const owedThen = status.balance + p.cents;
    if (owedThen > 0) return { kind: "upcoming", due: status.nextDue, cents: Math.min(owedThen, p.cents + Math.max(0, status.balance)) };
  }
  return null;
}
