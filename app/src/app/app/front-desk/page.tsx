import Link from "next/link";
import { StaffPageHeader } from "@/components/StaffPageHeader";
import ShareSurveyButton from "@/components/ShareSurveyButton";
import { StaffShell } from "@/components/StaffShell";
import { surveySettings } from "@/lib/surveys/settings";
import { requirePermission } from "@/lib/context";
import { calendarStaff } from "@/lib/data/calendar";
import { unreadCount } from "@/lib/inbox/server";
import { posData } from "@/lib/sell/pos";
import { toStylists } from "@/lib/staff/stylists";
import { createAdminClient } from "@/lib/supabase/admin";
import { addDays, formatDay, isDateStr, todayIn, zonedToUtc } from "@/lib/time/zone";
import When from "@/components/When";
import SellView from "../sell/SellView";
import { CheckInButton, CheckoutTabs } from "./DeskParts";

export const metadata = { title: "Front desk" };
export const dynamic = "force-dynamic";

const card = "rounded-2xl border border-line bg-surface p-4 sm:p-5";
const btn = "staff-control";
const STATUS: Record<string, string> = { pending: "Deposit due", booked: "Booked", confirmed: "Confirmed", checked_in: "Checked in", in_service: "In the chair", completed: "Done", no_show: "No-show" };

type Row = { id: string; start_at: string; end_at: string; status: string; staff_id: string; clients: { first_name: string; last_name: string | null } | null; appointment_services: { services: { name: string } | null }[] };

/** The desk's screen: the day's schedule beside checkout, and a register for walk-up sales. */
export default async function FrontDeskPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const ctx = await requirePermission(["booking.manage", "calendar.all"]);
  const tz = ctx.business.timezone;
  const today = todayIn(tz);
  const sp = await searchParams;
  const date = isDateStr(sp.date) ? sp.date : today;
  const start = zonedToUtc(date, 0, tz).toISOString();
  const end = zonedToUtc(addDays(date, 1), 0, tz).toISOString();
  // Everyone whose book this person may see, including people not taking new bookings: their visits still happen.
  const staff = (await calendarStaff(ctx)).filter((s) => ctx.can("calendar.all") || s.id === ctx.staff.id);
  const colors = new Map(toStylists(staff, { includeUnbookable: true }).map((s) => [s.id, s.color]));
  const names = new Map(staff.map((s) => [s.id, { name: s.display_name, color: colors.get(s.id) ?? null }]));
  const admin = createAdminClient();
  const canSell = ctx.can("sell");
  const canCheckout = ctx.can("checkout");
  const surveysOn = surveySettings(ctx.business.survey_settings).enabled;
  const [appts, pos, approvalsWaiting, unread, timeOff, pickups] = await Promise.all([
    staff.length
      ? ctx.supabase.from("appointments").select("id,start_at,end_at,status,staff_id,clients(first_name,last_name),appointment_services(services(name))")
        .eq("business_id", ctx.business.id).in("staff_id", staff.map((s) => s.id)).lt("start_at", end).gt("end_at", start)
        .in("status", ["pending", "booked", "confirmed", "checked_in", "in_service", "completed", "no_show"]).order("start_at")
      : Promise.resolve({ data: [], error: null }),
    canSell ? posData(ctx) : Promise.resolve(null),
    ctx.can("approvals.decide") ? admin.from("approvals").select("id", { count: "exact", head: true }).eq("business_id", ctx.business.id).eq("status", "pending").then((r) => r.count ?? 0) : Promise.resolve(null),
    ctx.can("inbox.use") ? unreadCount(admin, ctx.business.id, ctx.staff.id).catch(() => 0) : Promise.resolve(null),
    ctx.can("time.manage") ? admin.from("staff_time_off_requests").select("id", { count: "exact", head: true }).eq("business_id", ctx.business.id).eq("status", "pending").then((r) => r.count ?? 0) : Promise.resolve(null),
    canSell ? admin.from("shop_orders").select("id", { count: "exact", head: true }).eq("business_id", ctx.business.id).in("status", ["reserved", "ready"]).then((r) => r.count ?? 0) : Promise.resolve(null),
  ]);
  const rows = ((appts.data ?? []) as unknown as Row[]);
  const ready = rows.filter((r) => ["checked_in", "in_service"].includes(r.status));
  const who = (r: Row) => (r.clients ? [r.clients.first_name, r.clients.last_name].filter(Boolean).join(" ") : "Client");
  const services = (r: Row) => r.appointment_services.map((l) => l.services?.name).filter(Boolean).join(" + ") || "Appointment";
  const open = (r: Row) => `/app/calendar?date=${date}&view=day&appointment=${r.id}`;
  const attention = [
    approvalsWaiting !== null && { href: "/app/approvals", label: "Approvals waiting", count: approvalsWaiting },
    unread !== null && { href: "/app/inbox", label: "Unread messages", count: unread },
    timeOff !== null && { href: "/app/shifts", label: "Time off to review", count: timeOff },
    pickups !== null && { href: "/app/sell/orders", label: "Online orders to pick up", count: pickups },
  ].filter((x): x is { href: string; label: string; count: number } => !!x && x.count > 0);

  const visits = ready.length === 0 ? (
    <p className={`${card} text-sm text-muted`}>No one is waiting to check out. Check a client in from the schedule, or sell products and gift cards to anyone in the other tab.</p>
  ) : (
    <ul className={`${card} divide-y divide-line`}>
      {ready.map((r) => (
        <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
          <div className="min-w-0">
            <p className="font-semibold">{who(r)}</p>
            <p className="text-sm text-muted">{services(r)} · {names.get(r.staff_id)?.name ?? "Stylist"}</p>
          </div>
          <Link href={open(r)} className="staff-primary" aria-label={`Check out ${who(r)}`}>{canCheckout ? "Check out" : "Open visit"}</Link>
        </li>
      ))}
    </ul>
  );

  return (
    <StaffShell current="/app/front-desk">
      <main className="mx-auto max-w-6xl space-y-4 px-4 py-4">
        <StaffPageHeader title="Front desk" description={date === today ? "Today" : formatDay(date, { weekday: "long", month: "long", day: "numeric" })} actions={
          <div className="flex flex-wrap gap-2">
            <Link href={`/app/calendar?date=${date}&view=day&staff=all`} className="staff-primary">New booking</Link>
            {ctx.has("walkins") && <Link href="/app/walkins" className={btn}>Walk-ins</Link>}
            <Link href="/app/waitlist" className={btn}>Waitlist</Link>
            {ctx.can("ai.use") && <Link href="/app/ai" className={btn}>AI tools</Link>}
          </div>
        } />

        {attention.length > 0 && (
          <section aria-label="Needs attention" className="grid gap-3 sm:grid-cols-4">
            {attention.map((a) => (
              <Link key={a.href} href={a.href} className={`${card} block hover:bg-background`}>
                <span className="block font-display text-3xl tabular-nums">{a.count}</span>
                <span className="text-sm font-semibold">{a.label}</span>
              </Link>
            ))}
          </section>
        )}

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,30rem)]">
          <section aria-labelledby="schedule-h" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="schedule-h" className="text-lg font-bold">Schedule</h2>
              <nav aria-label="Day" className="flex flex-wrap gap-2 text-sm">
                <Link href={`/app/front-desk?date=${addDays(date, -1)}`} className={btn} aria-label="Previous day">←</Link>
                {date !== today && <Link href="/app/front-desk" className={btn}>Today</Link>}
                <Link href={`/app/front-desk?date=${addDays(date, 1)}`} className={btn} aria-label="Next day">→</Link>
                <Link href={`/app/calendar?date=${date}&view=day&staff=all`} className={btn}>Full calendar</Link>
              </nav>
            </div>
            {appts.error ? <p role="alert" className="staff-error">Couldn’t load the schedule. <Link href="/app/calendar" className="underline">Open Calendar</Link> to try there.</p> : rows.length === 0 ? (
              <p className={`${card} text-sm text-muted`}>Nothing booked{date === today ? " today" : " this day"}.</p>
            ) : (
              <ol className={`${card} divide-y divide-line`}>
                {rows.map((r) => {
                  const s = names.get(r.staff_id);
                  const arrived = ["checked_in", "in_service"].includes(r.status);
                  const upcoming = ["booked", "confirmed"].includes(r.status);
                  return (
                    <li key={r.id} className={`flex flex-wrap items-center gap-3 py-3 ${["completed", "no_show"].includes(r.status) ? "opacity-60" : ""}`}>
                      <span className="w-20 shrink-0 text-sm tabular-nums"><When at={r.start_at} tz={tz} /><span className="block text-xs text-muted"><When at={r.end_at} tz={tz} /></span></span>
                      <span aria-hidden className="h-10 w-1 shrink-0 rounded-full" style={{ background: s?.color ?? "currentColor" }} />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold wrap-anywhere">{who(r)}</p>
                        <p className="text-sm text-muted">{services(r)} · {s?.name ?? "Stylist"}</p>
                      </div>
                      <span className="rounded-full bg-background px-2 py-1 text-xs font-semibold">{STATUS[r.status] ?? r.status}</span>
                      <div className="flex flex-wrap gap-2">
                        {upcoming && ctx.can("booking.manage") && <CheckInButton id={r.id} label={who(r)} />}
                        {arrived && <Link href={open(r)} className="staff-primary">{canCheckout ? "Check out" : "Open"}</Link>}
                        {r.status === "pending" && <Link href={open(r)} className={btn}>Review deposit</Link>}
                        {r.status === "completed" && <Link href={`/app/receipt?appointment=${r.id}`} className={btn}>Receipt</Link>}
                        {r.status === "completed" && surveysOn && <ShareSurveyButton appointmentId={r.id} className={btn} />}
                        {!["completed", "no_show"].includes(r.status) && <Link href={`/app/print/appointment-card?appointment=${r.id}`} className={btn} aria-label={`Appointment card for ${who(r)}`}>Card</Link>}
                        {!arrived && r.status !== "pending" && <Link href={open(r)} className={btn}>Open</Link>}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>

          <section aria-labelledby="checkout-h" className="space-y-3">
            <h2 id="checkout-h" className="text-lg font-bold">Checkout</h2>
            {pos ? (
              <CheckoutTabs ready={ready.length} visits={visits} pos={<SellView embedded products={pos.products} clients={pos.clients} templates={pos.templates} methods={pos.methods} />} />
            ) : visits}
          </section>
        </div>
      </main>
    </StaffShell>
  );
}
