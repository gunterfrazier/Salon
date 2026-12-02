"use server";

import { revalidatePath } from "next/cache";
import { type Ctx, denied, featureOff, getContext } from "@/lib/context";
import { cleanClockSettings, cleanFix, whereIs, type ClockSettings, type Where } from "@/lib/clock/rules";
import { openEntry } from "@/lib/clock/server";
import { requestApproval } from "@/lib/approvals/server";
import { applyCorrection, correctionTimes } from "@/lib/clock/correct";
import { createAdminClient } from "@/lib/supabase/admin";

type Result = { ok: true; message?: string } | { ok: false; error: string; needsNote?: boolean };

async function salonFor(ctx: Ctx): Promise<{ settings: ClockSettings; point: { lat: number; lng: number } | null }> {
  const { data } = await ctx.supabase.from("businesses").select("clock_settings,lat,lng").eq("id", ctx.business.id).single();
  const point = data?.lat != null && data?.lng != null ? { lat: Number(data.lat), lng: Number(data.lng) } : null;
  return { settings: cleanClockSettings(data?.clock_settings), point };
}

const note = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, 300) || null;

/**
 * Where this clock-in/out happened, and whether it may go ahead. Off-site (or
 * no location) needs a manager: a manager clocking themselves just adds a note.
 */
function check(ctx: Ctx, s: ClockSettings, point: { lat: number; lng: number } | null, rawFix: unknown, why: string | null): { where: Where | null; override: boolean } | { error: string; needsNote?: boolean } {
  const fix = cleanFix(rawFix);
  const where = point && fix ? whereIs(point, fix, s.radiusMeters) : null;
  if (!s.requireOnSite || where?.onSite) return { where, override: false };
  const reason = !point ? "The salon's address isn't on its map yet (Settings → Salon)." : !fix ? "Your phone didn't share its location." : `You're about ${where!.meters < 1000 ? `${where!.meters} m` : `${(where!.meters / 1609).toFixed(1)} mi`} from the salon.`;
  if (!ctx.can("time.manage")) return { error: `${reason} Clock in and out at the salon, or ask a manager to do it for you.` };
  if (!why) return { error: `${reason} Add a note to clock anyway.`, needsNote: true };
  return { where, override: true };
}

export async function clockIn(rawFix: unknown, why?: string): Promise<Result> {
  const ctx = await getContext();
  const featureBlock = featureOff(ctx, "time_clock");
  if (featureBlock) return featureBlock;
  const { settings, point } = await salonFor(ctx);
  if (!settings.on) return { ok: false, error: "The time clock isn't on for this salon." };
  if (await openEntry(ctx.supabase, ctx.staff.id)) return { ok: false, error: "You're already clocked in." };
  const c = check(ctx, settings, point, rawFix, note(why));
  if ("error" in c) return { ok: false, error: c.error, needsNote: c.needsNote };
  const { error } = await ctx.supabase.from("time_entries").insert({
    business_id: ctx.business.id, staff_id: ctx.staff.id, clock_in: new Date().toISOString(), in_where: c.where, override_by: c.override ? ctx.staff.id : null, note: note(why),
  });
  if (error) return { ok: false, error: error.code === "23505" ? "You're already clocked in." : error.message };
  revalidatePath("/app/clock");
  return { ok: true, message: "Clocked in." };
}

export async function clockOut(rawFix: unknown, why?: string): Promise<Result> {
  const ctx = await getContext();
  const featureBlock = featureOff(ctx, "time_clock");
  if (featureBlock) return featureBlock;
  const { settings, point } = await salonFor(ctx);
  const open = await openEntry(ctx.supabase, ctx.staff.id);
  if (!open) return { ok: false, error: "You're not clocked in." };
  const c = check(ctx, settings, point, rawFix, note(why));
  if ("error" in c) return { ok: false, error: c.error, needsNote: c.needsNote };
  const { data: row } = await ctx.supabase.from("time_entries").select("note,override_by").eq("id", open.id).single();
  const { error } = await ctx.supabase
    .from("time_entries")
    .update({ clock_out: new Date().toISOString(), out_where: c.where, override_by: c.override ? ctx.staff.id : (row?.override_by ?? null), note: [row?.note, note(why)].filter(Boolean).join(" · ") || null })
    .eq("id", open.id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/app/clock");
  return { ok: true, message: "Clocked out." };
}

/** A manager clocks someone in or out (forgot, phone dead). Recorded as theirs, with a note. */
export async function clockFor(staffId: string, dir: "in" | "out", why: string): Promise<Result> {
  const ctx = await getContext();
  const featureBlock = featureOff(ctx, "time_clock");
  if (featureBlock) return featureBlock;
  const no = denied(ctx, "time.manage");
  if (no) return no;
  const n = note(why);
  if (!n) return { ok: false, error: "Add a note (e.g. “phone died”)." };
  const { data: st } = await ctx.supabase.from("staff").select("id").eq("id", staffId).eq("business_id", ctx.business.id).maybeSingle();
  if (!st) return { ok: false, error: "Pick the person." };
  const open = await openEntry(ctx.supabase, staffId);
  if (dir === "in") {
    if (open) return { ok: false, error: "They're already clocked in." };
    const { error } = await ctx.supabase.from("time_entries").insert({ business_id: ctx.business.id, staff_id: staffId, clock_in: new Date().toISOString(), override_by: ctx.staff.id, note: n });
    if (error) return { ok: false, error: error.message };
  } else {
    if (!open) return { ok: false, error: "They're not clocked in." };
    const { error } = await ctx.supabase.from("time_entries").update({ clock_out: new Date().toISOString(), override_by: ctx.staff.id, note: [open.note, n].filter(Boolean).join(" · ") }).eq("id", open.id);
    if (error) return { ok: false, error: error.message };
  }
  revalidatePath("/app/clock");
  return { ok: true };
}

/**
 * Fix a timesheet entry, in salon time: the date it started, clock-in and
 * clock-out ("HH:MM"; a clock-out earlier than clock-in is the next day).
 * The earlier times are kept with who changed them and why.
 */
export async function editEntry(id: string, date: string, inTime: string, outTime: string | null, why: string): Promise<Result> {
  const ctx = await getContext();
  const featureBlock = featureOff(ctx, "time_clock");
  if (featureBlock) return featureBlock;
  const no = denied(ctx, "time.manage");
  if (no) return no;
  const n = note(why);
  if (!n) return { ok: false, error: "Add a reason for the change." };
  const r = await applyCorrection(ctx.supabase, ctx.business.id, ctx.business.timezone, id, { date, in: inTime, out: outTime }, ctx.staff.id, n);
  if (!r.ok) return r;
  revalidatePath("/app/clock");
  revalidatePath("/app/pay");
  return { ok: true };
}

/**
 * Someone who can't edit timesheets asks for a fix to one of their own
 * entries. A manager approves it on the Approvals page, which applies it.
 */
export async function requestFix(id: string, date: string, inTime: string, outTime: string | null, why: string): Promise<Result> {
  const ctx = await getContext();
  const featureBlock = featureOff(ctx, "time_clock");
  if (featureBlock) return featureBlock;
  const n = note(why);
  if (!n) return { ok: false, error: "Say what needs fixing, e.g. “Forgot to clock out at 6:15”." };
  const t = correctionTimes({ date, in: inTime, out: outTime }, ctx.business.timezone);
  if (!t.ok) return t;
  const db = createAdminClient();
  const { data: row } = await db.from("time_entries").select("id,staff_id").eq("id", id).eq("business_id", ctx.business.id).maybeSingle();
  if (!row || row.staff_id !== ctx.staff.id) return { ok: false, error: "You can only ask to fix your own hours." };
  const r = await requestApproval(db, {
    businessId: ctx.business.id, kind: "punch_correction", subjectType: "time_entry", subjectId: id,
    summary: `${ctx.staff.display_name}: ${date} ${inTime}–${outTime ?? "still in"}`,
    payload: { date, in: inTime, out: outTime }, reason: n, requestedBy: ctx.staff.id,
  });
  if (!r.ok) return r;
  revalidatePath("/app/clock");
  return { ok: true, message: r.existing ? "You already asked to fix this one. A manager will look at it." : "Sent to a manager to approve." };
}

export async function deleteEntry(id: string): Promise<Result> {
  const ctx = await getContext();
  const featureBlock = featureOff(ctx, "time_clock");
  if (featureBlock) return featureBlock;
  const no = denied(ctx, "time.manage");
  if (no) return no;
  const { error } = await ctx.supabase.from("time_entries").delete().eq("id", id).eq("business_id", ctx.business.id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/app/clock");
  return { ok: true };
}

export async function saveClockSettings(raw: ClockSettings): Promise<Result> {
  const ctx = await getContext();
  const featureBlock = featureOff(ctx, "time_clock");
  if (featureBlock) return featureBlock;
  const no = denied(ctx, "time.manage");
  if (no) return no;
  const { error } = await ctx.supabase.from("businesses").update({ clock_settings: cleanClockSettings(raw) }).eq("id", ctx.business.id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/app/clock");
  return { ok: true, message: "Saved." };
}
