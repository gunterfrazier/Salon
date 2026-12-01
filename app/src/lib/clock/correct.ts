import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, isDateStr, parseHHMM, zonedToUtc } from "../time/zone";

export interface Correction {
  /** Salon date the shift started (YYYY-MM-DD). */
  date: string;
  /** "HH:MM" salon time; a clock-out earlier than clock-in is the next day. */
  in: string;
  out: string | null;
}

/** Turns a correction into instants, or says what's wrong with it. */
export function correctionTimes(c: Correction, tz: string, now = Date.now()): { ok: true; clockIn: string; clockOut: string | null } | { ok: false; error: string } {
  if (!isDateStr(c.date)) return { ok: false, error: "Pick the date." };
  let a: number;
  let b: number | null = null;
  try {
    const inMin = parseHHMM(c.in);
    a = zonedToUtc(c.date, inMin, tz).getTime();
    if (c.out) {
      const outMin = parseHHMM(c.out);
      b = zonedToUtc(outMin > inMin ? c.date : addDays(c.date, 1), outMin, tz).getTime();
    }
  } catch {
    return { ok: false, error: "Check the times." };
  }
  if (b !== null && b - a > 24 * 3_600_000) return { ok: false, error: "A shift can't be longer than 24 hours." };
  if (a > now + 60_000 || (b ?? 0) > now + 60_000) return { ok: false, error: "Times can't be in the future." };
  return { ok: true, clockIn: new Date(a).toISOString(), clockOut: b === null ? null : new Date(b).toISOString() };
}

/**
 * Fix a timesheet entry. The earlier times are kept in the entry's edit history
 * with who changed them and why, so the original punch is never lost.
 */
export async function applyCorrection(db: SupabaseClient, businessId: string, tz: string, entryId: string, c: Correction, by: string, why: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const t = correctionTimes(c, tz);
  if (!t.ok) return t;
  const { data: row } = await db.from("time_entries").select("clock_in,clock_out,edits").eq("id", entryId).eq("business_id", businessId).maybeSingle();
  if (!row) return { ok: false, error: "That entry is gone. Refresh." };
  const edits = [...((row.edits as unknown[]) ?? []), { at: new Date().toISOString(), by, note: why, clock_in: row.clock_in, clock_out: row.clock_out }];
  const { error } = await db.from("time_entries").update({ clock_in: t.clockIn, clock_out: t.clockOut, edits }).eq("id", entryId).eq("business_id", businessId);
  if (error) return { ok: false, error: error.code === "23505" ? "They already have an open shift." : error.message };
  return { ok: true };
}
