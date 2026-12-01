import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, wallParts, zonedToUtc } from "../time/zone";
import { breakMinutes, cleanBreaks, type Break } from "./breaks";
import { cleanClockSettings, hoursBy, weekOf, type ClockSettings, type Hours, type Worked } from "./rules";

export interface Entry {
  id: string;
  staffId: string;
  clockIn: string;
  clockOut: string | null;
  inOnSite: boolean | null;
  outOnSite: boolean | null;
  overridden: boolean;
  note: string | null;
  edited: boolean;
  /** Unpaid breaks; their minutes don't count as worked. */
  breaks: Break[];
  source: string;
}

const ENTRY_COLS = "id,staff_id,clock_in,clock_out,in_where,out_where,override_by,note,edits,breaks,source";

type Row = { id: string; staff_id: string; clock_in: string; clock_out: string | null; in_where: { onSite?: boolean } | null; out_where: { onSite?: boolean } | null; override_by: string | null; note: string | null; edits: unknown[]; breaks?: unknown; source?: string };

export const toEntry = (r: Row): Entry => ({
  id: r.id, staffId: r.staff_id, clockIn: r.clock_in, clockOut: r.clock_out,
  inOnSite: r.in_where?.onSite ?? null, outOnSite: r.out_where?.onSite ?? null,
  overridden: !!r.override_by, note: r.note, edited: Array.isArray(r.edits) && r.edits.length > 0,
  breaks: cleanBreaks(r.breaks), source: r.source ?? "app",
});

/** Shifts clocked in between two salon dates (inclusive), optionally for one person. */
export async function loadEntries(db: SupabaseClient, businessId: string, tz: string, from: string, to: string, onlyStaff?: string): Promise<Entry[]> {
  let q = db.from("time_entries").select(ENTRY_COLS).eq("business_id", businessId)
    .gte("clock_in", zonedToUtc(from, 0, tz).toISOString()).lt("clock_in", zonedToUtc(addDays(to, 1), 0, tz).toISOString()).order("clock_in");
  if (onlyStaff) q = q.eq("staff_id", onlyStaff);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return ((data ?? []) as Row[]).map(toEntry);
}

/** The shift someone is clocked in on right now, if any. */
export async function openEntry(db: SupabaseClient, staffId: string): Promise<Entry | null> {
  const { data } = await db.from("time_entries").select(ENTRY_COLS).eq("staff_id", staffId).is("clock_out", null).maybeSingle();
  return data ? toEntry(data as Row) : null;
}

const toWorked = (e: Entry, tz: string): Worked | null =>
  e.clockOut
    ? { staffId: e.staffId, date: wallParts(new Date(e.clockIn), tz).date, minutes: Math.max(0, Math.round((Date.parse(e.clockOut) - Date.parse(e.clockIn)) / 60000) - breakMinutes(e.breaks, e.clockOut)) }
    : null;

/**
 * Hours per person for [from, to], with weekly overtime that counts the
 * earlier days of the first week too (a pay period can start mid-week).
 */
export async function loadHours(db: SupabaseClient, businessId: string, tz: string, from: string, to: string, onlyStaff?: string): Promise<{ hours: Hours[]; settings: ClockSettings }> {
  const [{ data: b }, entries] = await Promise.all([
    db.from("businesses").select("clock_settings").eq("id", businessId).single(),
    loadEntries(db, businessId, tz, weekOf(from), to, onlyStaff),
  ]);
  const settings = cleanClockSettings(b?.clock_settings);
  const worked = entries.map((e) => toWorked(e, tz)).filter((w): w is Worked => !!w);
  const all = hoursBy(worked, settings);
  const before = hoursBy(worked.filter((w) => w.date < from), settings);
  const hours = all.map((h) => {
    const p = before.find((x) => x.staffId === h.staffId);
    return { staffId: h.staffId, minutes: h.minutes - (p?.minutes ?? 0), overtimeMinutes: h.overtimeMinutes - (p?.overtimeMinutes ?? 0) };
  });
  return { hours, settings };
}
