/** Pilot numbers for the platform page: setup completion and the guest booking funnel. */

export const BOOKING_STEPS = ["services", "when", "details", "booked"] as const;
export type BookingStep = (typeof BOOKING_STEPS)[number];
export type BookingLayout = "classic" | "photo";

export const BOOKING_STEP_LABELS: Record<BookingStep, string> = {
  services: "Opened booking",
  when: "Day and time",
  details: "Their details",
  booked: "Booked",
};

export interface SetupRow {
  step: string;
  startedAt: string;
  completedAt: string | null;
  launchedAt: string | null;
}

export interface SetupSummary {
  started: number;
  completed: number;
  launched: number;
  /** Middle time from starting setup to publishing online booking, in hours (null with none launched). */
  medianHoursToLaunch: number | null;
  /** Unfinished setups by the step they're on. */
  openByStep: Record<string, number>;
}

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function setupSummary(rows: SetupRow[]): SetupSummary {
  const hours = rows
    .filter((r) => r.launchedAt)
    .map((r) => (Date.parse(r.launchedAt!) - Date.parse(r.startedAt)) / 3_600_000)
    .filter((h) => Number.isFinite(h) && h >= 0);
  const openByStep: Record<string, number> = {};
  for (const r of rows) if (!r.completedAt) openByStep[r.step] = (openByStep[r.step] ?? 0) + 1;
  const m = median(hours);
  return {
    started: rows.length,
    completed: rows.filter((r) => r.completedAt).length,
    launched: rows.filter((r) => r.launchedAt).length,
    medianHoursToLaunch: m === null ? null : Math.round(m * 10) / 10,
    openByStep,
  };
}

export interface FunnelStep {
  step: BookingStep;
  count: number;
  /** Share of the step before that reached this one, 0–100 (null for the first step or nothing before). */
  kept: number | null;
}

/** Guests at each booking step for one layout, and how many continued from the step before. */
export function guestFunnel(rows: { layout: string; step: string; count: number }[], layout: BookingLayout): FunnelStep[] {
  const totals = new Map<string, number>();
  for (const r of rows) if (r.layout === layout) totals.set(r.step, (totals.get(r.step) ?? 0) + r.count);
  return BOOKING_STEPS.map((step, i) => {
    const count = totals.get(step) ?? 0;
    const before = i ? totals.get(BOOKING_STEPS[i - 1]) ?? 0 : 0;
    return { step, count, kept: i && before ? Math.round((Math.min(count, before) / before) * 100) : null };
  });
}

export const isBookingStep = (s: unknown): s is BookingStep => typeof s === "string" && (BOOKING_STEPS as readonly string[]).includes(s);
