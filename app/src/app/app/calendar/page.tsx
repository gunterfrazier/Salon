import Link from "next/link";
import { StaffShell } from "@/components/StaffShell";
import { canBookFor } from "@/lib/staff/sharing";
import { inboxBookingClient } from "@/lib/inbox/booking";
import { getContext } from "@/lib/context";
import { loadCalendar } from "@/lib/data/calendar";
import { isDateStr, startOfWeek, todayIn } from "@/lib/time/zone";
import CalendarView from "./CalendarView";

export const metadata = { title: "Calendar" };
export const dynamic = "force-dynamic";

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ date?: string; view?: string; staff?: string; appointment?: string; time?: string; inbox?: string }> }) {
  const sp = await searchParams;
  const ctx = await getContext();
  const inboxClient = sp.inbox ? await inboxBookingClient(ctx, sp.inbox).catch(() => null) : null;
  const view = sp.view === "week" ? "week" : sp.view === "month" ? "month" : "day";
  const day = isDateStr(sp.date) ? sp.date : todayIn(ctx.business.timezone);
  const from = view === "week" ? startOfWeek(day) : view === "month" ? startOfWeek(`${day.slice(0, 8)}01`) : day;
  const staff = sp.staff && /^[0-9a-f-]{36}$/.test(sp.staff) ? sp.staff : undefined;
  // Appointment links without a stylist may point to anyone the viewer can see.
  const requestedStaff = staff ?? (sp.staff === "all" || sp.appointment ? null : undefined);
  const data = await loadCalendar(ctx, { from, view, staff: requestedStaff, preferOwn: true, includeClient: inboxClient ?? undefined });

  const time = !sp.appointment && sp.time && /^([01]\d|2[0-3]):[0-5]\d$/.test(sp.time) && view === "day" && data.can.book ? sp.time : undefined;

  const viewer = { staffId: ctx.staff.id, role: ctx.staff.role, all: ctx.can("calendar.all") };
  const providers = sp.inbox ? data.stylists.filter((stylist) => canBookFor(viewer, stylist)) : [];
  const inbox = sp.inbox && providers.length && inboxClient && data.clients.some((client) => client.id === inboxClient)
    ? { threadId: sp.inbox, clientId: inboxClient, providers } : undefined;

  return (
    <StaffShell current="/app/calendar">
      {sp.inbox && !inbox && <p role="alert" className="staff-error mx-4 mt-4">Couldn’t open the booking review. Check that the conversation is open and linked to a client you can book, and that a stylist is available to take appointments. <Link href="/app/inbox" className="underline">Back to Inbox</Link></p>}
      <CalendarView key={`${day}:${sp.appointment ?? ""}:${time ?? ""}:${inbox?.threadId ?? ""}`} inbox={inbox} data={data} focusDate={day} initialAppointment={sp.appointment} initialTime={time} />
    </StaffShell>
  );
}
