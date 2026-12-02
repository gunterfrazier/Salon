import { StaffShell } from "@/components/StaffShell";
import { getContext } from "@/lib/context";
import { loadCalendar } from "@/lib/data/calendar";
import { isDateStr, startOfWeek, todayIn } from "@/lib/time/zone";
import CalendarView from "./CalendarView";

export const metadata = { title: "Calendar" };
export const dynamic = "force-dynamic";

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ date?: string; view?: string; staff?: string; appointment?: string; time?: string }> }) {
  const sp = await searchParams;
  const ctx = await getContext();
  const view = sp.view === "week" ? "week" : sp.view === "month" ? "month" : "day";
  const day = isDateStr(sp.date) ? sp.date : todayIn(ctx.business.timezone);
  const from = view === "week" ? startOfWeek(day) : view === "month" ? startOfWeek(`${day.slice(0, 8)}01`) : day;
  const staff = sp.staff && /^[0-9a-f-]{36}$/.test(sp.staff) ? sp.staff : undefined;
  // Appointment links without a stylist may point to anyone the viewer can see.
  const requestedStaff = staff ?? (sp.staff === "all" || sp.appointment ? null : undefined);
  const data = await loadCalendar(ctx, { from, view, staff: requestedStaff, preferOwn: true });

  const time = !sp.appointment && sp.time && /^([01]\d|2[0-3]):[0-5]\d$/.test(sp.time) && view === "day" && data.can.book ? sp.time : undefined;

  return (
    <StaffShell current="/app/calendar">
      <CalendarView key={`${day}:${sp.appointment ?? ""}:${time ?? ""}`} data={data} focusDate={day} initialAppointment={sp.appointment} initialTime={time} />
    </StaffShell>
  );
}
