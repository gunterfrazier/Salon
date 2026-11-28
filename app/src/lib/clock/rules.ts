/**
 * Time clock rules: who's on-site at clock-in/out, minutes worked, weekly
 * overtime and wages. The phone's location is only checked at those two
 * moments; nothing tracks people during a shift (that waits for the native app).
 */
import { milesBetween, type Point } from "../geo";
import { addDays, weekday } from "../time/zone";

export interface ClockSettings {
  /** The time clock is on for this salon. */
  on: boolean;
  /** Within this many meters of the salon's address counts as on-site. */
  radiusMeters: number;
  /** Clocking in or out has to happen on-site (otherwise a manager approves it). */
  requireOnSite: boolean;
  /** Overtime after this many hours in a week (0 = no overtime). */
  overtimeAfterHours: number;
  /** Overtime pay rate, e.g. 1.5 for time and a half. */
  overtimeRate: number;
}

export const DEFAULT_CLOCK: ClockSettings = { on: false, radiusMeters: 150, requireOnSite: true, overtimeAfterHours: 40, overtimeRate: 1.5 };

const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);

export function cleanClockSettings(raw: unknown): ClockSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    on: typeof r.on === "boolean" ? r.on : DEFAULT_CLOCK.on,
    radiusMeters: Math.round(num(r.radiusMeters, 50, 2000, DEFAULT_CLOCK.radiusMeters)),
    requireOnSite: typeof r.requireOnSite === "boolean" ? r.requireOnSite : DEFAULT_CLOCK.requireOnSite,
    overtimeAfterHours: num(r.overtimeAfterHours, 0, 80, DEFAULT_CLOCK.overtimeAfterHours),
    overtimeRate: Math.round(num(r.overtimeRate, 1, 3, DEFAULT_CLOCK.overtimeRate) * 100) / 100,
  };
}

export interface Fix {
  lat: number;
  lng: number;
  /** Phone's reported accuracy, meters. */
  accuracy: number;
}

export interface Where extends Fix {
  meters: number;
  onSite: boolean;
}

const METERS_PER_MILE = 1609.344;

/**
 * How far the phone is from the salon, and whether that's on-site. A fuzzy
 * reading gets the benefit of its accuracy, up to 100 m.
 */
export function whereIs(salon: Point, fix: Fix, radiusMeters: number): Where {
  const meters = Math.round(milesBetween(salon, fix) * METERS_PER_MILE);
  const slack = Math.min(Math.max(0, fix.accuracy || 0), 100);
  return { ...fix, meters, onSite: meters - slack <= radiusMeters };
}

/** A usable location reading from the browser, or null. */
export function cleanFix(raw: unknown): Fix | null {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const lat = Number(r.lat);
  const lng = Number(r.lng);
  const accuracy = Number(r.accuracy);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng, accuracy: Number.isFinite(accuracy) && accuracy >= 0 ? Math.round(accuracy) : 9999 };
}

/** Monday of the week a salon date is in (weeks run Monday–Sunday). */
export function weekOf(date: string): string {
  const w = weekday(date); // 0 = Sunday
  return addDays(date, -((w + 6) % 7));
}

export interface Worked {
  staffId: string;
  /** Salon date the shift started on. */
  date: string;
  minutes: number;
}

export interface Hours {
  staffId: string;
  minutes: number;
  overtimeMinutes: number;
}

/** Minutes per person, with overtime counted per Monday–Sunday week past the salon's threshold. */
export function hoursBy(worked: Worked[], s: Pick<ClockSettings, "overtimeAfterHours">): Hours[] {
  const byWeek = new Map<string, number>();
  const out = new Map<string, Hours>();
  const limit = s.overtimeAfterHours > 0 ? s.overtimeAfterHours * 60 : Infinity;
  for (const w of [...worked].sort((a, b) => a.date.localeCompare(b.date))) {
    const key = `${w.staffId}|${weekOf(w.date)}`;
    const before = byWeek.get(key) ?? 0;
    const after = before + w.minutes;
    byWeek.set(key, after);
    const ot = Math.max(0, after - Math.max(before, limit));
    const h = out.get(w.staffId) ?? { staffId: w.staffId, minutes: 0, overtimeMinutes: 0 };
    h.minutes += w.minutes;
    h.overtimeMinutes += ot;
    out.set(w.staffId, h);
  }
  return [...out.values()];
}

/** Wages in cents: regular minutes at the rate, overtime minutes at rate × overtime rate. */
export function wagesFor(h: Pick<Hours, "minutes" | "overtimeMinutes">, rateCents: number, overtimeRate: number): number {
  const regular = h.minutes - h.overtimeMinutes;
  return Math.round((regular * rateCents) / 60 + (h.overtimeMinutes * rateCents * overtimeRate) / 60);
}

/** "7h 30m" */
export const hm = (minutes: number) => `${Math.floor(minutes / 60)}h${minutes % 60 ? ` ${minutes % 60}m` : ""}`;
