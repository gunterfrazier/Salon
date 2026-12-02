/** The salon's weekly hours: each day open from–to, or closed (null). */
export const WEEK = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
export type Weekday = (typeof WEEK)[number];
export type WeeklyHours = Record<Weekday, [string, string] | null>;

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
export const DAY_NAMES: Record<Weekday, string> = { sun: "Sunday", mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday" };

/** Checked weekly hours, or the first problem in plain words. */
export function cleanWeeklyHours(raw: unknown): { ok: true; hours: WeeklyHours } | { ok: false; error: string } {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const hours = {} as WeeklyHours;
  for (const d of WEEK) {
    const v = r[d];
    if (!v) {
      hours[d] = null;
      continue;
    }
    if (!Array.isArray(v) || v.length !== 2 || !HHMM.test(String(v[0])) || !HHMM.test(String(v[1]))) return { ok: false, error: `Check the hours for ${DAY_NAMES[d]}.` };
    if (String(v[0]) >= String(v[1])) return { ok: false, error: `${DAY_NAMES[d]}: opening must be before closing.` };
    hours[d] = [String(v[0]), String(v[1])];
  }
  return { ok: true, hours };
}

export const openDays = (h: Partial<WeeklyHours> | null | undefined) => WEEK.filter((d) => !!h?.[d]).length;
