import { AppNav } from "@/components/AppNav";
import { getContext } from "@/lib/context";
import { cleanClockSettings, hoursBy, weekOf } from "@/lib/clock/rules";
import { loadEntries, openEntry } from "@/lib/clock/server";
import { addDays, isDateStr, toHHMM, todayIn, wallParts, zonedToUtc } from "@/lib/time/zone";
import ClockView, { type Row } from "./ClockView";

export const metadata = { title: "Time clock" };
export const dynamic = "force-dynamic";

export default async function ClockPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const ctx = await getContext();
  const sp = await searchParams;
  const tz = ctx.business.timezone;
  const manage = ctx.can("time.manage");
  const today = todayIn(tz);
  const week = isDateStr(sp.week) ? weekOf(sp.week) : weekOf(today);
  const end = addDays(week, 6);

  const [{ data: b }, { data: staff }, entries, mine, { data: shifts }, { data: openRows }] = await Promise.all([
    ctx.supabase.from("businesses").select("clock_settings,lat,lng").eq("id", ctx.business.id).single(),
    ctx.supabase.from("staff").select("id,display_name,active").eq("business_id", ctx.business.id).order("sort").order("created_at"),
    loadEntries(ctx.supabase, ctx.business.id, tz, week, end, manage ? undefined : ctx.staff.id),
    openEntry(ctx.supabase, ctx.staff.id),
    ctx.supabase.from("shifts").select("starts_at,ends_at,note").eq("staff_id", ctx.staff.id).not("published_at", "is", null)
      .gte("starts_at", zonedToUtc(today, 0, tz).toISOString()).lt("starts_at", zonedToUtc(addDays(today, 1), 0, tz).toISOString()).order("starts_at"),
    manage ? ctx.supabase.from("time_entries").select("id,staff_id,clock_in,in_where").eq("business_id", ctx.business.id).is("clock_out", null).order("clock_in") : Promise.resolve({ data: [] }),
  ]);
  const settings = cleanClockSettings(b?.clock_settings);
  const names = new Map((staff ?? []).map((s) => [s.id as string, s.display_name as string]));
  const local = (iso: string) => wallParts(new Date(iso), tz);
  const rows: Row[] = entries.map((e) => {
    const a = local(e.clockIn);
    return {
      id: e.id, staffId: e.staffId, name: names.get(e.staffId) ?? "Former team member", date: a.date, in: toHHMM(a.minutes),
      out: e.clockOut ? toHHMM(local(e.clockOut).minutes) : null,
      minutes: e.clockOut ? Math.round((Date.parse(e.clockOut) - Date.parse(e.clockIn)) / 60000) : null,
      offSite: e.inOnSite === false || e.outOnSite === false, overridden: e.overridden, edited: e.edited, note: e.note,
    };
  });
  const totals = hoursBy(rows.filter((r) => r.minutes !== null).map((r) => ({ staffId: r.staffId, date: r.date, minutes: r.minutes! })), settings);

  return (
    <>
      <AppNav current="/app/clock" businessName={ctx.business.name} />
      <ClockView
        me={ctx.staff.id}
        manage={manage}
        settings={settings}
        hasAddress={b?.lat != null && b?.lng != null}
        open={mine ? toHHMM(local(mine.clockIn).minutes) : null}
        shiftsToday={(shifts ?? []).map((s) => `${toHHMM(local(s.starts_at).minutes)}–${toHHMM(local(s.ends_at).minutes)}${s.note ? ` · ${s.note}` : ""}`)}
        week={week}
        thisWeek={weekOf(today)}
        onClock={(openRows ?? []).map((o) => ({ id: o.id as string, staffId: o.staff_id as string, name: names.get(o.staff_id as string) ?? "Former team member", since: toHHMM(local(o.clock_in as string).minutes), sinceDate: local(o.clock_in as string).date, offSite: (o.in_where as { onSite?: boolean } | null)?.onSite === false }))}
        today={today}
        rows={rows}
        totals={totals.map((t) => ({ ...t, name: names.get(t.staffId) ?? "Former team member" }))}
        people={(staff ?? []).filter((s) => s.active).map((s) => ({ id: s.id as string, name: s.display_name as string }))}
      />
    </>
  );
}
