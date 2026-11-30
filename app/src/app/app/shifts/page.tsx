import { AppNav } from "@/components/AppNav";
import { getContext } from "@/lib/context";
import { weekOf } from "@/lib/clock/rules";
import { addDays, addMonths, isDateStr, toHHMM, todayIn, wallParts, zonedToUtc } from "@/lib/time/zone";
import { dayCoverage, projectedMinutes, staffingRules, type CoverageShift } from "@/lib/staffing/coverage";
import { closureForDate, mergeHolidays } from "@/lib/schedule/holidays";
import { loadDaysOff } from "@/lib/data/schedule";
import { createAdminClient } from "@/lib/supabase/admin";
import TimeOff from "./TimeOff";
import CoverageRules from "./CoverageRules";
import ShiftsView from "./ShiftsView";

export const metadata = { title: "Staff schedule" };
export const dynamic = "force-dynamic";

/** Who works when, by week. Everyone sees it; managers set it. */
export default async function ShiftsPage({ searchParams }: { searchParams: Promise<{ week?: string; day?: string }> }) {
  const ctx = await getContext();
  const sp = await searchParams;
  const tz = ctx.business.timezone;
  const today = todayIn(tz);
  const week = isDateStr(sp.week) ? weekOf(sp.week) : weekOf(today);
  const manage = ctx.can("time.manage");
  const selected = isDateStr(sp.day) && sp.day >= week && sp.day < addDays(week, 7) ? sp.day : week;
  const month = `${selected.slice(0, 7)}-01`;
  const nextMonth = addMonths(month, 1);
  const rangeStart = zonedToUtc(month < week ? month : week, 0, tz);
  const rangeEnd = zonedToUtc(addDays(nextMonth > addDays(week, 7) ? nextMonth : addDays(week, 7), 1), 0, tz);
  const since = zonedToUtc(week, 0, tz);
  const weekEnd = zonedToUtc(addDays(week, 7), 0, tz);

  const db = createAdminClient();
  const [{ data: staff }, { data: shifts }, { data: location }, daysOff, { data: audit }, { data: requests }, { data: entries }] = await Promise.all([
    ctx.supabase.from("staff").select("id,display_name,role,pay_type,bookable").eq("business_id", ctx.business.id).eq("active", true).is("suspended_at", null).order("sort").order("created_at"),
    ctx.supabase.from("shifts").select("id,staff_id,starts_at,ends_at,note,revision,published_at").eq("business_id", ctx.business.id)
      .gt("ends_at", rangeStart.toISOString()).lt("starts_at", rangeEnd.toISOString()).order("starts_at"),
    ctx.supabase.from("businesses").select("staffing_rules").eq("id", ctx.business.id).maybeSingle(),
    loadDaysOff(ctx.supabase, ctx.business.id, rangeStart, rangeEnd),
    manage ? ctx.supabase.from("shift_audit").select("id,event,recorded_at").eq("business_id", ctx.business.id).order("id", { ascending: false }).limit(8) : Promise.resolve({ data: [] }),
    db.from("staff_time_off_requests").select("id,staff_id,first_day,last_day,status,reason").eq("business_id", ctx.business.id)
      .or(`status.eq.pending,and(first_day.lt.${addDays(week, 7)},last_day.gte.${week}),and(status.eq.approved,first_day.lt.${nextMonth},last_day.gte.${month})`)
      .order("first_day").limit(300),
    db.from("time_entries").select("id,staff_id,clock_in,clock_out,planning_approved_at").eq("business_id", ctx.business.id)
      .not("clock_out", "is", null).gt("clock_out", since.toISOString()).lt("clock_in", weekEnd.toISOString()),
  ]);
  const rules = staffingRules(location?.staffing_rules);
  const roles = new Map<string, CoverageShift["role"]>();
  for (const person of staff ?? []) {
    if (person.role === "renter" || person.pay_type === "booth_rent") continue;
    if (person.role === "front_desk") roles.set(person.id, "front_desk");
    else if (person.bookable) roles.set(person.id, "stylist");
  }
  const visibleShifts = (shifts ?? []).filter((shift) => manage || !!shift.published_at);
  const clashes = (shift: typeof visibleShifts[number], request: NonNullable<typeof requests>[number]) =>
    shift.staff_id === request.staff_id && Date.parse(shift.ends_at) > zonedToUtc(request.first_day, 0, tz).getTime() &&
    Date.parse(shift.starts_at) < zonedToUtc(addDays(request.last_day, 1), 0, tz).getTime();
  const conflicts = new Set(visibleShifts.filter((shift) => (requests ?? []).some((request) => request.status === "approved" && clashes(shift, request))).map((shift) => shift.id));
  const now = new Date().getTime();
  const from = since.getTime();
  const to = weekEnd.getTime();
  const overlapMinutes = (start: string, end: string, earliest = from) => Math.max(0, Math.round((Math.min(to, Date.parse(end)) - Math.max(earliest, Date.parse(start))) / 60000));
  const hours = Object.fromEntries((staff ?? []).filter((person) => manage || person.id === ctx.staff.id).map((person) => {
    const planned = visibleShifts.filter((shift) => shift.staff_id === person.id);
    const actual = (entries ?? []).filter((entry) => entry.staff_id === person.id && entry.planning_approved_at)
      .reduce((minutes, entry) => minutes + overlapMinutes(entry.clock_in, entry.clock_out), 0);
    const remaining = planned.filter((shift) => !conflicts.has(shift.id)).reduce((minutes, shift) => minutes + overlapMinutes(shift.starts_at, shift.ends_at, Math.max(from, now)), 0);
    return [person.id, { scheduled: planned.reduce((minutes, shift) => minutes + overlapMinutes(shift.starts_at, shift.ends_at), 0), actual, projected: projectedMinutes(actual, remaining) }];
  }));
  const requestsForViewer = (requests ?? []).filter((request) => manage || request.staff_id === ctx.staff.id);
  const assignments: CoverageShift[] = visibleShifts.flatMap((shift) => {
    const role = roles.get(shift.staff_id);
    return role && !conflicts.has(shift.id) ? [{ staffId: shift.staff_id, role, start: Date.parse(shift.starts_at), end: Date.parse(shift.ends_at) }] : [];
  });
  const holidays = mergeHolidays(ctx.business.holidays);
  const coverage = [];
  for (let date = month; date < nextMonth; date = addDays(date, 1)) {
    const closure = closureForDate(date, tz, holidays, daysOff);
    coverage.push(dayCoverage(date, tz, rules, !!closure && closure.kind !== "blocked_hours", assignments));
  }
  const local = (iso: string) => wallParts(new Date(iso), tz);
  return (
    <>
      <AppNav current="/app/shifts" businessName={ctx.business.name} />
      <ShiftsView
        coverage={<CoverageRules key={week} coverage={coverage} rules={rules} manage={manage} month={month} selected={selected} audit={audit ?? []} week={week} location={ctx.business.name} />}
        timeOff={<TimeOff manage={manage} today={today} rows={requestsForViewer.map((request) => ({
          id: request.id, name: (staff ?? []).find((person) => person.id === request.staff_id)?.display_name ?? "Employee",
          first: request.first_day, last: request.last_day, status: request.status, reason: request.reason,
          affected: visibleShifts.filter((shift) => clashes(shift, request)).length,
        }))} />}
        hours={hours}
        approvals={manage ? (entries ?? []).filter((entry) => !entry.planning_approved_at).map((entry) => ({
          id: entry.id, clockOut: entry.clock_out, name: (staff ?? []).find((person) => person.id === entry.staff_id)?.display_name ?? "Employee",
          minutes: overlapMinutes(entry.clock_in, entry.clock_out),
        })) : []}
        manage={manage}
        me={ctx.staff.id}
        week={week}
        thisWeek={weekOf(today)}
        // Booth renters set their own days; the schedule is for the salon's employees.
        people={(staff ?? []).filter((s) => s.role !== "renter" && s.pay_type !== "booth_rent").map((s) => ({ id: s.id as string, name: s.display_name as string }))}
        shifts={visibleShifts.filter((s) => Date.parse(s.starts_at) >= since.getTime() && Date.parse(s.starts_at) < weekEnd.getTime()).map((s) => {
          const a = local(s.starts_at);
          const b = local(s.ends_at);
          return { id: s.id as string, staffId: s.staff_id as string, date: a.date, start: toHHMM(a.minutes), end: toHHMM(b.minutes), minutes: Math.round((Date.parse(s.ends_at) - Date.parse(s.starts_at)) / 60000), note: s.note as string | null, conflict: conflicts.has(s.id), published: !!s.published_at, revision: Number(s.revision) };
        })}
      />
    </>
  );
}
