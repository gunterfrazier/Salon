import Link from "next/link";
import { StaffPageHeader } from "@/components/StaffPageHeader";
import { Icon } from "@/components/TabBar";
import { StaffShell } from "@/components/StaffShell";
import { calendarStaff } from "@/lib/data/calendar";
import { addDays, formatTime, todayIn, zonedToUtc } from "@/lib/time/zone";
import { requirePermission } from "@/lib/context";
import { unreadCount } from "@/lib/inbox/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata = { title: "Front desk" };
export const dynamic = "force-dynamic";

const card = "rounded-2xl border border-line bg-surface p-4 sm:p-5";
const btn = "staff-control";

/** For the salon's own devices: the check-in kiosk and the screens around the salon. */
export default async function FrontDeskPage() {
  const ctx = await requirePermission(["booking.manage", "calendar.all"]);
  const kiosk = ctx.can("booking.manage");
  const manage = ctx.can("settings.salon");
  const tz = ctx.business.timezone;
  const date = todayIn(tz);
  const start = zonedToUtc(date, 0, tz).toISOString();
  const end = zonedToUtc(addDays(date, 1), 0, tz).toISOString();
  const [screenResult, appointments] = await Promise.all([
    ctx.supabase.from("screens").select("id,name,audience").eq("business_id", ctx.business.id).order("sort").order("created_at"),
    (async () => {
      const allowed = (await calendarStaff(ctx)).filter((staff) => ctx.can("calendar.all") || staff.id === ctx.staff.id);
      if (!allowed.length) return { data: [], error: null };
      return ctx.supabase.from("appointments")
        .select("id,start_at,status,clients(first_name,last_name),appointment_services(services(name))")
        .eq("business_id", ctx.business.id).in("staff_id", allowed.map((staff) => staff.id))
        .lt("start_at", end).gt("end_at", start)
        .in("status", ["booked", "confirmed", "checked_in", "in_service", "pending"]).order("start_at");
    })().catch(() => ({ data: null, error: true })),
  ]);
  const screens = screenResult.data ?? [];
  // What's waiting on someone: approvals, unread client messages, time-off requests.
  const admin = createAdminClient();
  const [approvalsWaiting, unread, timeOff] = await Promise.all([
    ctx.can("approvals.decide") ? admin.from("approvals").select("id", { count: "exact", head: true }).eq("business_id", ctx.business.id).eq("status", "pending").then((r) => r.count ?? 0) : Promise.resolve(null),
    ctx.can("inbox.use") ? unreadCount(admin, ctx.business.id, ctx.staff.id).catch(() => 0) : Promise.resolve(null),
    ctx.can("time.manage") ? admin.from("staff_time_off_requests").select("id", { count: "exact", head: true }).eq("business_id", ctx.business.id).eq("status", "pending").then((r) => r.count ?? 0) : Promise.resolve(null),
  ]);
  const attention = [
    approvalsWaiting !== null && { href: "/app/approvals", label: "Approvals waiting", count: approvalsWaiting },
    unread !== null && { href: "/app/inbox", label: "Unread client messages", count: unread },
    timeOff !== null && { href: "/app/shifts", label: "Time off to review", count: timeOff },
  ].filter((x): x is { href: string; label: string; count: number } => !!x);
  const rows = (appointments.data ?? []) as unknown as { id: string; start_at: string; status: string; clients: { first_name: string; last_name: string | null } | null; appointment_services: { services: { name: string } | null }[] }[];
  const arrivals = rows.filter((row) => ["booked", "confirmed", "pending"].includes(row.status));
  const visits = rows.filter((row) => ["checked_in", "in_service"].includes(row.status));
  const canCheckout = ctx.can("checkout");
  return (
    <StaffShell current="/app/front-desk">
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-4">
        <StaffPageHeader title="Front desk" description="Arrivals and visits for today" actions={kiosk && (
          <Link href="/app/walkins" className="staff-primary">Walk-ins</Link>
        )} />
        {kiosk && <Link href="/app/waitlist" className={btn}>Waitlist</Link>}
        {attention.length > 0 && (
          <section aria-label="Needs attention" className="grid gap-3 sm:grid-cols-3">
            {attention.map((a) => (
              <Link key={a.href} href={a.href} className={`${card} block hover:bg-background`}>
                <span className="block font-display text-3xl tabular-nums">{a.count}</span>
                <span className="text-sm font-semibold">{a.label}</span>
              </Link>
            ))}
          </section>
        )}
        {appointments.error ? <p role="alert" className="staff-error">Couldn’t load today’s visits. <Link href="/app/calendar" className="underline">Open Calendar</Link> to try there.</p> : (
          <div className="grid gap-3 lg:grid-cols-2">
            {[{ title: "Arrivals", rows: arrivals }, { title: "Checked in and in service", rows: visits }].map((group) => (
              <section key={group.title} className={card} aria-label={group.title}>
                <h2 className="text-lg font-bold">{group.title}</h2>
                {group.rows.length ? <ul className="mt-2 divide-y divide-line">
                  {group.rows.map((appointment) => {
                    const client = appointment.clients ? [appointment.clients.first_name, appointment.clients.last_name].filter(Boolean).join(" ") : "Client";
                    const arrived = ["checked_in", "in_service"].includes(appointment.status);
                    const action = appointment.status === "pending" ? "Review deposit" : arrived ? canCheckout ? "Check out" : "View visit" : kiosk ? "Check in" : "View visit";
                    return <li key={appointment.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                      <div className="min-w-0">
                        <p className="font-semibold wrap-anywhere">{client}</p>
                        <p className="text-sm text-muted">{formatTime(new Date(appointment.start_at), tz)} · {appointment.appointment_services.map((line) => line.services?.name).filter(Boolean).join(" + ") || "Appointment"}</p>
                        {appointment.status === "pending" && <p className="text-sm font-semibold">Pending deposit</p>}
                      </div>
                      <Link href={`/app/calendar?date=${date}&view=day&appointment=${appointment.id}`} aria-label={`${action} · ${client}`} className={btn}>{action}</Link>
                    </li>;
                  })}
                </ul> : <p className="mt-2 text-sm text-muted">{group.title === "Arrivals" ? "No arrivals to review today." : "No visits waiting for checkout."}</p>}
              </section>
            ))}
          </div>
        )}
        <details className={card}>
          <summary className="cursor-pointer font-semibold focus-visible:outline-2">Kiosk and displays</summary>
          <div className="mt-3 space-y-4">
            {kiosk && (
              <section className={`${card} flex flex-wrap items-center gap-4`}>
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-water text-[#2c182d]"><Icon name="book" /></span>
                <div className="min-w-0 flex-1 basis-52">
                  <h2 className="text-lg font-semibold">Check-in kiosk</h2>
                  <p className="text-sm text-muted">Clients can check in and complete outstanding forms on this device.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link href="/app/kiosk" className="inline-flex min-h-11 items-center rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-on-accent">Open kiosk</Link>
                  {(ctx.can("settings.salon") || ctx.can("time.manage")) && <Link href="/app/devices" className={btn}>Lock a tablet</Link>}
                </div>
              </section>
            )}
            <section className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-semibold">Screens</h2>
                {manage && <Link href="/app/screens" className={`${btn} bg-surface`}>Set up screens</Link>}
              </div>
              {screens.length ? (
                <ul className="grid gap-3 sm:grid-cols-2">
                  {screens.map((s) => (
                    <li key={s.id} className={card}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="break-words font-semibold">{s.name}</p>
                        <p className="rounded-full bg-background px-2 py-1 text-xs font-semibold text-muted">{s.audience === "staff" ? "Staff only" : "Public"}</p>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Link href={`/app/screens/${s.id}/play`} className={btn}>Open on this device</Link>
                        <Link href={`/app/screens/${s.id}/remote`} className={btn}>Remote</Link>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={`${card} text-sm text-muted`}>{manage ? "No screens yet. Set up a front-window sign, a waiting-area TV or a stylist station under Screens." : "No screens set up yet. Ask the salon owner."}</p>
              )}
            </section>
          </div>
        </details>
      </main>
    </StaffShell>
  );
}
