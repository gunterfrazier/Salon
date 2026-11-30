import { AppNav } from "@/components/AppNav";
import { getContext } from "@/lib/context";
import { weekOf } from "@/lib/clock/rules";
import { addDays, addMonths, isDateStr, toHHMM, todayIn, wallParts, zonedToUtc } from "@/lib/time/zone";
import { dayCoverage, staffingRules, type CoverageShift } from "@/lib/staffing/coverage";
import { closureForDate, mergeHolidays } from "@/lib/schedule/holidays";
import { loadDaysOff } from "@/lib/data/schedule";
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

  const [{ data: staff }, { data: shifts }, { data: location }, daysOff, { data: audit }] = await Promise.all([
    ctx.supabase.from("staff").select("id,display_name,role,pay_type,bookable").eq("business_id", ctx.business.id).eq("active", true).is("suspended_at", null).order("sort").order("created_at"),
    ctx.supabase.from("shifts").select("id,staff_id,starts_at,ends_at,note,revision,published_at").eq("business_id", ctx.business.id)
      .gt("ends_at", rangeStart.toISOString()).lt("starts_at", rangeEnd.toISOString()).order("starts_at"),
    ctx.supabase.from("businesses").select("staffing_rules").eq("id", ctx.business.id).maybeSingle(),
    loadDaysOff(ctx.supabase, ctx.business.id, rangeStart, rangeEnd),
    manage ? ctx.supabase.from("shift_audit").select("id,event,recorded_at").eq("business_id", ctx.business.id).order("id", { ascending: false }).limit(8) : Promise.resolve({ data: [] }),
  ]);
  const rules = staffingRules(location?.staffing_rules);
  const roles = new Map<string, CoverageShift["role"]>();
  for (const person of staff ?? []) {
    if (person.role === "renter" || person.pay_type === "booth_rent") continue;
    if (person.role === "front_desk") roles.set(person.id, "front_desk");
    else if (person.bookable) roles.set(person.id, "stylist");
  }
  const visibleShifts = (shifts ?? []).filter((shift) => manage || !!shift.published_at);
  const assignments: CoverageShift[] = visibleShifts.flatMap((shift) => {
    const role = roles.get(shift.staff_id);
    return role ? [{ staffId: shift.staff_id, role, start: Date.parse(shift.starts_at), end: Date.parse(shift.ends_at) }] : [];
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
        manage={manage}
        me={ctx.staff.id}
        week={week}
        thisWeek={weekOf(today)}
        // Booth renters set their own days; the schedule is for the salon's employees.
        people={(staff ?? []).filter((s) => s.role !== "renter" && s.pay_type !== "booth_rent").map((s) => ({ id: s.id as string, name: s.display_name as string }))}
        shifts={visibleShifts.filter((s) => Date.parse(s.starts_at) >= since.getTime() && Date.parse(s.starts_at) < weekEnd.getTime()).map((s) => {
          const a = local(s.starts_at);
          const b = local(s.ends_at);
          return { id: s.id as string, staffId: s.staff_id as string, date: a.date, start: toHHMM(a.minutes), end: toHHMM(b.minutes), minutes: Math.round((Date.parse(s.ends_at) - Date.parse(s.starts_at)) / 60000), note: s.note as string | null, published: !!s.published_at, revision: Number(s.revision) };
        })}
      />
    </>
  );
}
