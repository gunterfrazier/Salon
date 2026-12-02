import { addDays, WEEKDAY_KEYS, weekday } from "../time/zone";

type Hours = Partial<Record<(typeof WEEKDAY_KEYS)[number], [string, string] | null>>;

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/**
 * Sample openings for the owner's booking preview: the next open days by the
 * salon's weekly hours, with a few times each. Nothing real is looked up or held.
 */
export function sampleAvailability(today: string, hours: Hours, days = 21): { dates: string[]; times: Record<string, string[]> } {
  const dates: string[] = [];
  const times: Record<string, string[]> = {};
  for (let i = 0; i < days; i++) {
    const d = addDays(today, i);
    const h = hours[WEEKDAY_KEYS[weekday(d)]];
    if (!h) continue;
    const [open, close] = [toMin(h[0]), toMin(h[1])];
    // On the hour, leaving an hour before closing; one gap so it looks like a real day.
    const slots: string[] = [];
    for (let m = open; m <= close - 60; m += 60) slots.push(toTime(m));
    if (slots.length > 3) slots.splice(2, 1);
    slots.splice(6);
    if (!slots.length) continue;
    dates.push(d);
    times[d] = slots;
  }
  return { dates, times };
}
