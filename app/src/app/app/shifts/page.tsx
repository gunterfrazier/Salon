import { AppNav } from "@/components/AppNav";
import { getContext } from "@/lib/context";
import { weekOf } from "@/lib/clock/rules";
import { addDays, isDateStr, toHHMM, todayIn, wallParts, zonedToUtc } from "@/lib/time/zone";
import ShiftsView from "./ShiftsView";

export const metadata = { title: "Staff schedule" };
export const dynamic = "force-dynamic";

/** Who works when, by week. Everyone sees it; managers set it. */
export default async function ShiftsPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const ctx = await getContext();
  const sp = await searchParams;
  const tz = ctx.business.timezone;
  const today = todayIn(tz);
  const week = isDateStr(sp.week) ? weekOf(sp.week) : weekOf(today);
  const [{ data: staff }, { data: shifts }] = await Promise.all([
    ctx.supabase.from("staff").select("id,display_name,role,pay_type").eq("business_id", ctx.business.id).eq("active", true).is("suspended_at", null).order("sort").order("created_at"),
    ctx.supabase.from("shifts").select("id,staff_id,starts_at,ends_at,note").eq("business_id", ctx.business.id)
      .gte("starts_at", zonedToUtc(week, 0, tz).toISOString()).lt("starts_at", zonedToUtc(addDays(week, 7), 0, tz).toISOString()).order("starts_at"),
  ]);
  const local = (iso: string) => wallParts(new Date(iso), tz);
  return (
    <>
      <AppNav current="/app/shifts" businessName={ctx.business.name} />
      <ShiftsView
        manage={ctx.can("time.manage")}
        me={ctx.staff.id}
        week={week}
        thisWeek={weekOf(today)}
        // Booth renters set their own days; the schedule is for the salon's employees.
        people={(staff ?? []).filter((s) => s.role !== "renter" && s.pay_type !== "booth_rent").map((s) => ({ id: s.id as string, name: s.display_name as string }))}
        shifts={(shifts ?? []).map((s) => {
          const a = local(s.starts_at);
          const b = local(s.ends_at);
          return { id: s.id as string, staffId: s.staff_id as string, date: a.date, start: toHHMM(a.minutes), end: toHHMM(b.minutes), minutes: Math.round((Date.parse(s.ends_at) - Date.parse(s.starts_at)) / 60000), note: s.note as string | null };
        })}
      />
    </>
  );
}
