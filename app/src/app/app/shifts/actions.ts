"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { denied, featureOff, getContext } from "@/lib/context";
import { addDays, isDateStr, parseHHMM, wallParts, zonedToUtc } from "@/lib/time/zone";

type Result = { ok: true; message?: string } | { ok: false; error: string };

/** A shift on the staff schedule, in salon time (an end before the start runs past midnight). */
export async function addShift(staffId: string, date: string, start: string, end: string, note: string): Promise<Result> {
  const ctx = await getContext();
  const featureBlock = featureOff(ctx, "time_clock");
  if (featureBlock) return featureBlock;
  const no = denied(ctx, "time.manage");
  if (no) return no;
  if (!isDateStr(date)) return { ok: false, error: "Pick the day." };
  let a: Date;
  let b: Date;
  try {
    const s = parseHHMM(start);
    const e = parseHHMM(end);
    a = zonedToUtc(date, s, ctx.business.timezone);
    b = zonedToUtc(e > s ? date : addDays(date, 1), e, ctx.business.timezone);
  } catch {
    return { ok: false, error: "Check the times." };
  }
  if (b.getTime() - a.getTime() > 16 * 3_600_000) return { ok: false, error: "A shift can be up to 16 hours." };
  const { data: st } = await ctx.supabase.from("staff").select("id").eq("id", staffId).eq("business_id", ctx.business.id).eq("active", true).maybeSingle();
  if (!st) return { ok: false, error: "Pick the person." };
  const { data: clash } = await ctx.supabase.from("shifts").select("id").eq("staff_id", staffId).lt("starts_at", b.toISOString()).gt("ends_at", a.toISOString()).limit(1);
  if (clash?.length) return { ok: false, error: "That overlaps another shift for them." };
  const { error } = await ctx.supabase.from("shifts").insert({ business_id: ctx.business.id, staff_id: staffId, starts_at: a.toISOString(), ends_at: b.toISOString(), note: note.trim().slice(0, 120) || null, created_by: ctx.staff.id, published_at: null });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/app/shifts");
  return { ok: true };
}

export async function deleteShift(id: string, revision: number): Promise<Result> {
  const ctx = await getContext();
  const featureBlock = featureOff(ctx, "time_clock");
  if (featureBlock) return featureBlock;
  const no = denied(ctx, "time.manage");
  if (no) return no;
  const { data, error } = await ctx.supabase.from("shifts").delete().eq("id", id).eq("business_id", ctx.business.id).eq("revision", revision).select("id").maybeSingle();
  if (error || !data) return { ok: false, error: "That shift changed. Refresh and try again." };
  revalidatePath("/app/shifts");
  return { ok: true };
}

/** Copy every shift from one week (Monday) into the next, skipping any that would overlap. */
export async function copyWeek(week: string): Promise<Result> {
  const ctx = await getContext();
  const featureBlock = featureOff(ctx, "time_clock");
  if (featureBlock) return featureBlock;
  const no = denied(ctx, "time.manage");
  if (no) return no;
  if (!isDateStr(week)) return { ok: false, error: "Pick the week." };
  const tz = ctx.business.timezone;
  const from = zonedToUtc(week, 0, tz);
  const to = zonedToUtc(addDays(week, 7), 0, tz);
  const [{ data: src }, { data: next }] = await Promise.all([
    ctx.supabase.from("shifts").select("staff_id,starts_at,ends_at,note").eq("business_id", ctx.business.id).gte("starts_at", from.toISOString()).lt("starts_at", to.toISOString()),
    ctx.supabase.from("shifts").select("staff_id,starts_at,ends_at").eq("business_id", ctx.business.id).gte("starts_at", to.toISOString()).lt("starts_at", zonedToUtc(addDays(week, 14), 0, tz).toISOString()),
  ]);
  // Same wall-clock times a week later (so a daylight-saving change doesn't shift them an hour).
  const shift = (iso: string) => {
    const w = wallParts(new Date(iso), tz);
    return zonedToUtc(addDays(w.date, 7), w.minutes, tz);
  };
  const rows = (src ?? [])
    .map((s) => ({ business_id: ctx.business.id, staff_id: s.staff_id, starts_at: shift(s.starts_at).toISOString(), ends_at: shift(s.ends_at).toISOString(), note: s.note, created_by: ctx.staff.id, published_at: null }))
    .filter((r) => !(next ?? []).some((n) => n.staff_id === r.staff_id && Date.parse(n.starts_at) < Date.parse(r.ends_at) && Date.parse(n.ends_at) > Date.parse(r.starts_at)));
  if (!rows.length) return { ok: true, message: "Nothing to copy." };
  const { error } = await ctx.supabase.from("shifts").insert(rows);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/app/shifts");
  return { ok: true, message: `Copied ${rows.length} shift${rows.length === 1 ? "" : "s"} to next week.` };
}

export async function saveStaffingRules(raw: unknown): Promise<Result> {
  const ctx = await getContext();
  const featureBlock = featureOff(ctx, "time_clock");
  if (featureBlock) return featureBlock;
  const no = denied(ctx, "time.manage");
  if (no) return no;
  const { validateStaffingRules } = await import("@/lib/staffing/coverage");
  const rules = validateStaffingRules(raw);
  if (!rules) return { ok: false, error: "Check coverage days, times, and required staff counts." };
  const { error } = await ctx.supabase.from("businesses").update({ staffing_rules: rules }).eq("id", ctx.business.id);
  if (error) return { ok: false, error: "Couldn't save staffing rules. Try again." };
  revalidatePath("/app/shifts");
  return { ok: true, message: "Staffing rules saved." };
}

export async function moveShift(id: string, revision: number, staffId: string, date: string): Promise<Result> {
  const ctx = await getContext();
  const featureBlock = featureOff(ctx, "time_clock");
  if (featureBlock) return featureBlock;
  const no = denied(ctx, "time.manage");
  if (no) return no;
  if (!isDateStr(date)) return { ok: false, error: "Pick the destination day." };
  const { data: old } = await ctx.supabase.from("shifts").select("starts_at,ends_at").eq("id", id)
    .eq("business_id", ctx.business.id).eq("revision", revision).maybeSingle();
  if (!old) return { ok: false, error: "That shift changed. Refresh and try again." };
  const timezone = ctx.business.timezone;
  const start = wallParts(new Date(old.starts_at), timezone);
  const end = wallParts(new Date(old.ends_at), timezone);
  const startsAt = zonedToUtc(date, start.minutes, timezone);
  const endsAt = zonedToUtc(end.date === start.date ? date : addDays(date, 1), end.minutes, timezone);
  const { data, error } = await ctx.supabase.from("shifts")
    .update({ staff_id: staffId, starts_at: startsAt.toISOString(), ends_at: endsAt.toISOString(), published_at: null })
    .eq("id", id).eq("business_id", ctx.business.id).eq("revision", revision).select("id").maybeSingle();
  if (error || !data) return { ok: false, error: error?.message ?? "That shift changed. Refresh and try again." };
  revalidatePath("/app/shifts");
  return { ok: true, message: "Shift moved to the draft schedule." };
}

export async function publishStaffingWeek(picks: { id: string; revision: number }[]): Promise<Result> {
  const ctx = await getContext();
  const featureBlock = featureOff(ctx, "time_clock");
  if (featureBlock) return featureBlock;
  const no = denied(ctx, "time.manage");
  if (no) return no;
  if (!Array.isArray(picks) || !picks.length || picks.length > 500) return { ok: false, error: "Select a week with draft shifts." };
  const { data, error } = await createAdminClient().rpc("publish_staffing_week", { location: ctx.business.id, picks, actor_id: ctx.user.id });
  if (error) return { ok: false, error: error.code === "40001" ? "The draft schedule changed. Refresh and review it." : "Couldn't publish the schedule." };
  revalidatePath("/app/shifts");
  revalidatePath("/app/clock");
  return { ok: true, message: `Published ${data} shift${data === 1 ? "" : "s"}.` };
}

export async function requestStaffTimeOff(first: string, last: string, reason: string): Promise<Result> {
  const ctx = await getContext();
  const featureBlock = featureOff(ctx, "time_clock");
  if (featureBlock) return featureBlock;
  if (!isDateStr(first) || !isDateStr(last) || first > last || last > addDays(first, 366)) {
    return { ok: false, error: "Enter a valid date range of up to one year." };
  }
  if (!ctx.staff.id) return { ok: false, error: "Select a staff account." };
  const { error } = await createAdminClient().from("staff_time_off_requests").insert({
    business_id: ctx.business.id, staff_id: ctx.staff.id, first_day: first, last_day: last, reason: reason.trim().slice(0, 240) || null,
  });
  if (error) return { ok: false, error: "Couldn't submit this request." };
  revalidatePath("/app/shifts");
  return { ok: true, message: "Time off requested." };
}

export async function decideStaffTimeOff(id: string, status: "approved" | "declined" | "cancelled"): Promise<Result> {
  const ctx = await getContext();
  const featureBlock = featureOff(ctx, "time_clock");
  if (featureBlock) return featureBlock;
  const manage = ctx.can("time.manage");
  if (!["approved", "declined", "cancelled"].includes(status) || (!manage && status !== "cancelled")) return { ok: false, error: "This change requires a manager." };
  let update = createAdminClient().from("staff_time_off_requests")
    .update({ status, decided_by: ctx.user.id, decided_at: new Date().toISOString() })
    .eq("business_id", ctx.business.id).eq("id", id)
    .in("status", manage && status === "cancelled" ? ["pending", "approved"] : ["pending"]);
  if (!manage) update = update.eq("staff_id", ctx.staff.id);
  const { data, error } = await update.select("id").maybeSingle();
  if (error || !data) return { ok: false, error: "This request changed or is no longer available." };
  revalidatePath("/app/shifts");
  return { ok: true, message: `Request ${status}.` };
}

export async function approvePlanningEntry(id: string, clockOut: string): Promise<Result> {
  const ctx = await getContext();
  const featureBlock = featureOff(ctx, "time_clock");
  if (featureBlock) return featureBlock;
  const no = denied(ctx, "time.manage");
  if (no) return no;
  const { data, error } = await createAdminClient().from("time_entries")
    .update({ planning_approved_at: new Date().toISOString(), planning_approved_by: ctx.user.id })
    .eq("business_id", ctx.business.id).eq("id", id).eq("clock_out", clockOut).is("planning_approved_at", null).select("id").maybeSingle();
  if (error || !data) return { ok: false, error: "That entry changed. Refresh and review it." };
  revalidatePath("/app/shifts");
  return { ok: true, message: "Actual hours approved for staffing projections." };
}
