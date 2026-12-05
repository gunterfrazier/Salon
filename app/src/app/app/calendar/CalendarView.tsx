"use client";

import Link from "next/link";
import ShareSurveyButton from "@/components/ShareSurveyButton";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition } from "react";
import { StaffPageHeader } from "@/components/StaffPageHeader";
import { StatusChip } from "@/components/StatusChip";
import type { CalAppointment, CalendarData } from "@/lib/data/calendar-types";
import { reviveClientState } from "@/lib/data/clients-shared";
import { duration, money } from "@/lib/format";
import { addDays, formatDateTime, formatDay, formatTime, formatTimeRange, parseHHMM, toHHMM, tzAbbrev, wallParts, weekday, WEEKDAY_KEYS, zonedToUtc, zoneLabel, isDateStr, addMonths, formatClock } from "@/lib/time/zone";
import { clientChips, NEW_CLIENT_STATE } from "@/lib/ui/standing";
import { useViewerZone } from "@/lib/time/viewer";
import type { StatusKey } from "@/lib/ui/status-colors";

type Chip = { status: StatusKey; text?: string };
type CloseKind = "checkout" | "cancel" | "no_show" | "move";
const OPEN_STATUSES = new Set(["pending", "booked", "confirmed", "checked_in", "in_service"]);
const STATUS_LABEL: Record<string, string> = { completed: "Completed", no_show: "No-show", cancelled: "Cancelled", pending: "Pending deposit" };
import { advanceAppointment, markDepositReceived } from "./actions";
import BookingSheet, { sampleTimes } from "./BookingSheet";
import { closureForDate } from "@/lib/schedule/holidays";
import { firstName } from "@/lib/staff/stylists";
import ProcessingTimer from "./ProcessingTimer";
import CheckoutSheet from "./CheckoutSheet";
import CloseSheet from "./CloseSheet";
import MoveSheet from "./MoveSheet";
import FindTimeSheet, { type FindTimeStart } from "./FindTimeSheet";

const SNAP = 15;

function openWindow(data: CalendarData, date: string): [number, number] | null {
  const h = data.hours[WEEKDAY_KEYS[weekday(date)]];
  return h ? [parseHHMM(h[0]), parseHHMM(h[1])] : null;
}

export default function CalendarView({ data, focusDate, initialAppointment, initialTime, inbox, sampleOpenTimes = false }: { data: CalendarData; focusDate: string; initialAppointment?: string; initialTime?: string; inbox?: { threadId: string; clientId: string; providers: CalendarData["stylists"] }; /** Dev preview: work out open times in the browser. */ sampleOpenTimes?: boolean }) {
  const router = useRouter();
  const tz = data.timezone;
  /** Display zone (this device's); grid, days and hours stay in the salon's `tz`. */
  const view = useViewerZone(tz);
  const dates = useMemo(() => Array.from({ length: data.days }, (_, i) => addDays(data.from, i)), [data.from, data.days]);
  const pxPerMin = data.view === "week" ? 1 : 1.5;
  const [now, setNow] = useState<Date | null>(null);
  const [selection, setSelection] = useState(initialAppointment ?? null);
  const selected = data.appointments.find((appointment) => appointment.id === selection);
  const [booking, setBooking] = useState<{ date: string; time: string; serviceIds?: string[]; clientId?: string | null; staffId?: string | null; threadId?: string } | null>(inbox ? { date: focusDate, time: "", clientId: inbox.clientId, threadId: inbox.threadId, staffId: inbox.providers.some((stylist) => stylist.id === data.viewStaff) ? data.viewStaff : undefined } : initialTime && data.can.book ? { date: focusDate, time: initialTime, staffId: data.viewStaff } : null);
  const [finding, setFinding] = useState<FindTimeStart | null>(null);
  const [closing, setClosing] = useState<{ a: CalAppointment; kind: CloseKind } | null>(null);
  const done = () => {
    setClosing(null);
    setSelection(null);
    router.refresh();
  };

  useEffect(() => {
    // Client-only clock (avoids server/browser mismatch); refresh each minute.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(t);
  }, []);

  // Visible hours: business hours and any appointments, padded by an hour.
  const [startMin, endMin] = useMemo(() => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const d of dates) {
      const w = openWindow(data, d);
      if (w) [lo, hi] = [Math.min(lo, w[0]), Math.max(hi, w[1])];
    }
    for (const a of data.appointments) {
      if (!dates.includes(wallParts(new Date(a.start), tz).date)) continue;
      lo = Math.min(lo, wallParts(new Date(a.start), tz).minutes);
      const e = wallParts(new Date(a.end), tz);
      hi = Math.max(hi, e.minutes || 1440);
    }
    if (!Number.isFinite(lo)) [lo, hi] = [9 * 60, 17 * 60];
    return [Math.max(0, Math.floor(lo / 60) * 60 - 60), Math.min(1440, Math.ceil(hi / 60) * 60 + 60)];
  }, [dates, data, tz]);
  const height = (endMin - startMin) * pxPerMin;
  const hoursMarks = Array.from({ length: (endMin - startMin) / 60 + 1 }, (_, i) => startMin + i * 60);
  const dayScroll = useRef<HTMLDivElement>(null);
  const positioned = useRef<string | null>(null);
  const scrollKey = `chairvana:calendar:${data.me}:${data.from}:${data.viewStaff ?? "all"}`;
  const linkedAppointment = data.appointments.find((appointment) => appointment.id === initialAppointment);
  const linkedMinute = initialTime ? parseHHMM(initialTime) : linkedAppointment ? wallParts(new Date(linkedAppointment.start), tz).minutes : null;
  const firstAppointment = data.appointments.find((appointment) => !["cancelled", "no_show"].includes(appointment.status));
  const firstMinute = firstAppointment ? wallParts(new Date(firstAppointment.start), tz).minutes : null;
  const period = openWindow(data, data.from);
  const openMinute = period?.[0] ?? null;
  const closeMinute = period?.[1] ?? null;

  useLayoutEffect(() => {
    const grid = dayScroll.current;
    if (!grid || data.view !== "day") {
      positioned.current = null;
      return;
    }
    const visit = `${scrollKey}:${linkedMinute ?? ""}`;
    if (positioned.current === visit) return;
    positioned.current = visit;
    try {
      const saved = linkedMinute === null ? sessionStorage.getItem(scrollKey) : null;
      if (saved !== null && Number.isFinite(Number(saved))) {
        grid.scrollTop = Number(saved);
        return;
      }
    } catch {
      // Private browsing may disable storage.
    }
    const clock = wallParts(new Date(), tz);
    const duringHours = clock.date === data.from && openMinute !== null && closeMinute !== null
      && clock.minutes >= openMinute && clock.minutes < closeMinute;
    const target = linkedMinute ?? (duringHours ? clock.minutes : firstMinute ?? openMinute ?? startMin);
    grid.scrollTop = Math.max(0, (target - startMin - 30) * pxPerMin);
  }, [closeMinute, data.from, data.view, firstMinute, linkedMinute, openMinute, pxPerMin, scrollKey, startMin, tz]);


  const monthFirst = `${focusDate.slice(0, 8)}01`;
  const prevDate = data.view === "month" ? addMonths(monthFirst, -1) : addDays(data.from, -data.days);
  const nextDate = data.view === "month" ? addMonths(monthFirst, 1) : addDays(data.from, data.days);
  const href = (date: string, view = data.view, staff = data.viewStaff) => `/app/calendar?view=${view}&date=${date}&staff=${staff ?? "all"}`;
  const manyStylists = data.stylists.length > 1;
  const showStylist = manyStylists && !data.viewStaff;
  const title =
    data.view === "day"
      ? formatDay(data.from, { weekday: "long", month: "long", day: "numeric", year: "numeric" })
      : data.view === "month"
        ? formatDay(monthFirst, { month: "long", year: "numeric" })
        : `${formatDay(dates[0], { month: "short", day: "numeric" })} – ${formatDay(dates[6], { month: "short", day: "numeric", year: "numeric" })}`;

  const chipsFor = (a: CalAppointment): Chip[] => {
    const st = data.clientStates[a.clientId];
    const { chips } = clientChips(st ? reviveClientState(st) : NEW_CLIENT_STATE, data.policy, now ?? new Date(a.start));
    if (a.depositRequired > 0) chips.push(a.depositPaid >= a.depositRequired ? { status: "deposit_paid" } : { status: "card_needed", text: `Deposit ${money(a.depositRequired)} due` });
    if (a.quiet) chips.push({ status: "quiet" });
    return chips;
  };

  function onColumnClick(e: React.MouseEvent<HTMLDivElement>, date: string) {
    const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
    const m = Math.round((startMin + y / pxPerMin) / SNAP) * SNAP;
    setBooking({ date, time: toHHMM(Math.min(Math.max(m, 0), 1440 - SNAP)) });
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-4">
      <StaffPageHeader title="Calendar" actions={data.can.book && (
        <button type="button" onClick={() => setBooking({ date: data.view === "day" ? data.from : focusDate, time: "" })} className="staff-primary">
          New appointment
        </button>
      )} />
      <section aria-label="Calendar controls" className="staff-filter mt-3 space-y-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <div className="flex shrink-0 items-center gap-1" role="group" aria-label="Change calendar period">
            <Link aria-label="Previous" href={href(prevDate)} className="staff-control">‹</Link>
            <Link aria-label="Next" href={href(nextDate)} className="staff-control">›</Link>
          </div>
          <div className="min-w-0 flex-1 basis-36">
            <h2 className="wrap-anywhere text-base font-bold">{title}</h2>
            <p className="text-xs text-muted">
              {view === tz
                ? zoneLabel(tz, zonedToUtc(dates[0], 12 * 60, tz))
                : `Times in your time zone (${tzAbbrev(new Date(), view)}). Salon hours are ${zoneLabel(tz)}.`}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap rounded-xl border border-line p-0.5 text-sm" role="group" aria-label="View">
            {(["day", "week", "month"] as const).map((v) => (
              <Link key={v} href={href(focusDate, v)} aria-current={data.view === v ? "page" : undefined}
                className={`inline-flex min-h-10 items-center rounded-lg px-2.5 capitalize focus-visible:outline-2 ${data.view === v ? "bg-foreground font-semibold text-background" : ""}`}>
                {v}
              </Link>
            ))}
          </div>
          {manyStylists && data.can.all && (
            <select value={data.viewStaff ?? ""} onChange={(e) => router.push(href(focusDate, data.view, e.target.value || null))}
              className="staff-control min-w-0" aria-label="Whose calendar">
              <option value="">Everyone</option>
              {data.stylists.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}
          <details>
            <summary className="staff-control cursor-pointer">Calendar options</summary>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {focusDate !== data.today && <Link href={href(data.today)} className="staff-control">Today</Link>}
              <label className="staff-control">
                <span>Go to</span>
                <input type="date" defaultValue={focusDate} key={focusDate}
                  onChange={(e) => isDateStr(e.target.value) && router.push(href(e.target.value))}
                  className="min-w-0 bg-transparent" aria-label="Go to date" />
              </label>
              <button type="button" onClick={() => setFinding({})} className="staff-control">Find a time</button>
            </div>
          </details>
        </div>
      </section>

      <p className="mt-3 text-xs text-muted">
        {data.view === "month" ? (
          "Tap a day to open it."
        ) : (
          <>
            Tap an empty time to book it. <span className="processing-stripes inline-block h-3 w-6 rounded align-middle" /> striped = processing time, open for a short service.
          </>
        )}
      </p>

      {data.view === "month" ? (
        <MonthGrid data={data} dates={dates} monthFirst={monthFirst} href={href} />
      ) : (
      <div
        ref={data.view === "day" ? dayScroll : undefined}
        role={data.view === "day" ? "region" : undefined}
        aria-label={data.view === "day" ? "Day schedule" : undefined}
        tabIndex={data.view === "day" ? 0 : undefined}
        className={`mt-3 overflow-x-auto rounded-2xl border border-line bg-surface focus-visible:outline-2 ${data.view === "day" ? "max-h-[clamp(14rem,55dvh,40rem)] overflow-y-auto overscroll-contain" : ""}`}
        onScroll={data.view === "day" && linkedMinute === null ? (event) => {
          try { sessionStorage.setItem(scrollKey, String(event.currentTarget.scrollTop)); } catch {}
        } : undefined}
      >
        <div className={data.view === "week" ? "min-w-[760px]" : ""}>
          {/* Day headers */}
          <div className={`flex border-b border-line bg-surface ${data.view === "day" ? "sticky top-0 z-30" : ""}`}>
            <div className="flex w-14 shrink-0 items-end justify-end px-1 pb-2 text-[11px] font-semibold text-muted" title={zoneLabel(view, zonedToUtc(dates[0], 12 * 60, tz))}>
              {tzAbbrev(zonedToUtc(dates[0], 12 * 60, tz), view)}
            </div>
            {dates.map((d) => {
              const w = openWindow(data, d);
              const isToday = d === data.today;
              const label = (
                <span className={isToday ? "font-bold text-accent" : ""}>
                  {formatDay(d, { weekday: "short" })} {formatDay(d, { month: "numeric", day: "numeric" })}
                </span>
              );
              return (
                <div key={d} className="flex-1 border-l border-line px-2 py-2 text-sm">
                  {data.view === "week" ? <Link href={href(d, "day")} className="hover:underline">{label}</Link> : label}
                  {(() => {
                    const c = closureForDate(d, tz, data.holidays, data.daysOff);
                    if (c && c.kind !== "blocked_hours")
                      return <p className="text-xs font-semibold text-red-700 dark:text-red-300">Closed: {c.label}</p>;
                    return <p className="text-xs text-muted">{w ? formatTimeRange(zonedToUtc(d, w[0], tz), zonedToUtc(d, w[1], tz), view) : "Closed"}</p>;
                  })()}
                </div>
              );
            })}
          </div>

          {/* Grid */}
          <div className="flex">
            <div className="relative w-14 shrink-0" style={{ height }}>
              {hoursMarks.slice(0, -1).map((m) => (
                <span key={m} className="absolute right-2 -translate-y-1/2 text-[11px] text-muted" style={{ top: (m - startMin) * pxPerMin }}>
                  {m === startMin ? "" : formatClock(zonedToUtc(dates[0], m, tz), view).replace(":00", "")}
                </span>
              ))}
            </div>
            {dates.map((d) => {
              const dayClosure = closureForDate(d, tz, data.holidays, data.daysOff);
              const w = dayClosure && dayClosure.kind !== "blocked_hours" ? null : openWindow(data, d);
              const dayStart = zonedToUtc(d, 0, tz);
              const dayEnd = zonedToUtc(addDays(d, 1), 0, tz);
              const blocks = data.daysOff.filter((o) => new Date(o.start) < dayEnd && new Date(o.end) > dayStart && !(new Date(o.start) <= dayStart && new Date(o.end) >= dayEnd));
              const dayAppts = data.appointments.filter((a) => wallParts(new Date(a.start), tz).date === d);
              // Appointments booked inside another's processing time get their own lane.
              const lanes = dayAppts.map((a, i) =>
                dayAppts.slice(0, i).filter((o) => new Date(o.start) < new Date(a.end) && new Date(a.start) < new Date(o.end)).length,
              );
              const nowWall = now ? wallParts(now, tz) : null;
              return (
                <div
                  key={d}
                  className="relative flex-1 cursor-copy border-l border-line bg-closed"
                  style={{ height }}
                  onClick={(e) => onColumnClick(e, d)}
                  aria-label={`${formatDay(d)}: tap an empty time to book`}
                >
                  {w && <div className="absolute inset-x-0 bg-surface" style={{ top: (w[0] - startMin) * pxPerMin, height: (w[1] - w[0]) * pxPerMin }} />}
                  {blocks.map((o) => {
                    const from = Math.max(startMin, wallParts(new Date(Math.max(new Date(o.start).getTime(), dayStart.getTime())), tz).minutes);
                    const toRaw = new Date(o.end) >= dayEnd ? 1440 : wallParts(new Date(o.end), tz).minutes;
                    const to = Math.min(endMin, toRaw);
                    if (to <= from) return null;
                    return (
                      <div key={o.id} className="processing-stripes pointer-events-none absolute inset-x-0 bg-closed px-2 py-1 text-[11px] font-semibold text-muted" style={{ top: (from - startMin) * pxPerMin, height: (to - from) * pxPerMin }}>
                        {o.reason || "Blocked"} · {formatTimeRange(new Date(Math.max(new Date(o.start).getTime(), dayStart.getTime())), new Date(Math.min(new Date(o.end).getTime(), dayEnd.getTime())), view)}
                      </div>
                    );
                  })}
                  {hoursMarks.map((m) => (
                    <div key={m} className="pointer-events-none absolute inset-x-0 border-t border-line" style={{ top: (m - startMin) * pxPerMin }} />
                  ))}
                  {nowWall && nowWall.date === d && nowWall.minutes >= startMin && nowWall.minutes <= endMin && (
                    <div className="pointer-events-none absolute inset-x-0 z-20 border-t-2 border-red-600" style={{ top: (nowWall.minutes - startMin) * pxPerMin }} aria-hidden />
                  )}
                  {dayAppts.map((a, i) => (
                    <AppointmentBlock
                      stylist={showStylist ? data.stylists.find((s) => s.id === a.staffId) ?? { name: data.staffNames[a.staffId] ?? "", color: "#888888" } : null}
                      key={a.id}
                      lane={lanes[i]}
                      a={a}
                      tz={tz}
                      top={(wallParts(new Date(a.start), tz).minutes - startMin) * pxPerMin}
                      pxPerMin={pxPerMin}
                      compact={data.view === "week"}
                      chips={chipsFor(a)}
                      onOpen={() => setSelection(a.id)}
                    />
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      )}


      {selected && !closing && (
        <AppointmentDetails a={selected} tz={tz} chips={chipsFor(selected)} data={data} now={now} onClose={() => setSelection(null)} onAction={(kind) => setClosing({ a: selected, kind })} onDepositDone={done} onStatusChanged={() => router.refresh()} />
      )}
      {closing?.kind === "checkout" && (
        <CheckoutSheet
          a={closing.a}
          data={data}
          onClose={() => setClosing(null)}
          onDone={() => {
            const a = closing.a;
            done();
            // Offer to book the next visit right away, same services and client.
            setFinding({ title: `Book ${a.clientName}'s next visit`, serviceIds: a.services.map((s) => s.serviceId), clientId: a.clientId, rebook: true });
          }}
        />
      )}
      {finding && (
        <FindTimeSheet
          data={data}
          start={finding}
          onClose={() => setFinding(null)}
          onPick={(p) => {
            setFinding(null);
            setBooking({ date: p.date, time: p.time, serviceIds: p.serviceIds, clientId: p.clientId, staffId: p.staffId });
          }}
        />
      )}
      {closing?.kind === "move" && <MoveSheet a={closing.a} data={data} onClose={() => setClosing(null)} onDone={done} />}
      {closing && (closing.kind === "cancel" || closing.kind === "no_show") && <CloseSheet a={closing.a} data={data} mode={closing.kind} onClose={() => setClosing(null)} onDone={done} />}
      {booking && (
        <BookingSheet
          loadTimes={sampleOpenTimes ? sampleTimes(data) : undefined}
          data={booking.threadId && inbox ? { ...data, stylists: inbox.providers } : data}
          initialDate={booking.date}
          initialTime={booking.time}
          initialServiceIds={booking.serviceIds}
          initialClientId={booking.clientId}
          initialStaffId={booking.staffId}
          inboxThreadId={booking.threadId}
          onClose={() => setBooking(null)}
          onSaved={() => {
            setBooking(null);
            router.refresh();
          }}
        />
      )}
    </main>
  );
}

function AppointmentBlock({
  stylist, a, tz, top, pxPerMin, compact, chips, onOpen, lane,
}: {
  a: CalAppointment; tz: string; top: number; pxPerMin: number; compact: boolean; lane: number;
  chips: Chip[];
  onOpen: () => void;
  stylist?: { name: string; color: string } | null;
}) {
  const view = useViewerZone(tz);
  const start = new Date(a.start).getTime();
  const end = new Date(a.end).getTime();
  const h = ((end - start) / 60000) * pxPerMin;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
      className={`processing-stripes appt-block absolute right-1 flex flex-col items-stretch justify-start overflow-hidden rounded-lg border-l-4 text-left ${OPEN_STATUSES.has(a.status) ? "" : "appt-done"}`}
      style={{ top, height: Math.max(h, 22), left: lane ? `${Math.min(25 + lane * 15, 60)}%` : 4, zIndex: 10 + lane, ...(stylist ? { borderLeftColor: stylist.color } : {}) }}
      aria-label={`${a.clientName}, ${formatTimeRange(new Date(a.start), new Date(a.end), view)}`}
    >
      {a.busy.map((b, i) => (
        <span
          key={i}
          className="appt-busy absolute inset-x-0"
          style={{ top: ((new Date(b.start).getTime() - start) / 60000) * pxPerMin, height: ((new Date(b.end).getTime() - new Date(b.start).getTime()) / 60000) * pxPerMin }}
          aria-hidden
        />
      ))}
      <span className="relative block p-1.5 text-xs leading-tight">
        <span className="font-semibold">{a.clientName}</span>
        {stylist && <span className="ml-1 text-[11px] text-muted">· {firstName(stylist.name)}</span>}
        {(!OPEN_STATUSES.has(a.status) || a.status === "pending") && <span className="ml-1 text-[11px] font-semibold uppercase text-muted">· {STATUS_LABEL[a.status] ?? a.status}</span>}
        <span className="block text-muted">{formatTime(new Date(a.start), view)} · {a.services.map((s) => s.name).join(" + ")}</span>
        {!compact && chips.length > 0 && (
          <span className="mt-1 flex flex-wrap gap-1">
            {chips.map((c, i) => <StatusChip key={i} status={c.status} text={c.text} size="sm" />)}
          </span>
        )}
        {compact && chips.length > 0 && <span className="mt-0.5 block">{chips.map((c, i) => <StatusChip key={i} status={c.status} text=" " size="sm" />)}</span>}
      </span>
    </button>
  );
}

function DepositReceived({ a, data, onDone }: { a: CalAppointment; data: CalendarData; onDone: () => void }) {
  const [amount, setAmount] = useState(((a.depositRequired - a.depositPaid) / 100).toFixed(2));
  const [method, setMethod] = useState("venmo_direct");
  const [reference, setReference] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, start] = useTransition();
  return (
    <div className="mt-3 rounded-lg border border-line p-3 text-sm">
      <p className="font-semibold">Deposit received?</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        <label className="flex items-center gap-1">$<input type="number" step="0.01" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} className="w-full rounded-lg border border-line bg-background px-2 py-2" aria-label="Deposit amount received" /></label>
        <select value={method} onChange={(e) => setMethod(e.target.value)} className="rounded-lg border border-line bg-background px-2 py-2" aria-label="Deposit method">
          {data.paymentMethods.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
        </select>
        <input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Reference" className="rounded-lg border border-line bg-background px-2 py-2" aria-label="Deposit reference" />
      </div>
      {error && <p className="mt-2 text-red-700 dark:text-red-300" role="alert">{error}</p>}
      <button
        disabled={saving}
        onClick={() =>
          start(async () => {
            const r = await markDepositReceived(a.id, Math.round(Number(amount) * 100), method, reference);
            if (r.ok) onDone();
            else setError(r.error);
          })
        }
        className="mt-2 rounded-lg bg-accent px-4 py-2 font-semibold text-on-accent disabled:opacity-40"
      >
        {saving ? "Saving…" : "Mark deposit received"}
      </button>
    </div>
  );
}

function AppointmentDetails({
  a, tz, chips, data, now, onClose, onAction, onDepositDone, onStatusChanged,
}: {
  a: CalAppointment; tz: string; chips: Chip[];
  data: CalendarData; now: Date | null; onClose: () => void; onAction: (k: CloseKind) => void; onDepositDone: () => void; onStatusChanged: () => void;
}) {
  const view = useViewerZone(tz);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);

  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const nextStatus = a.status === "checked_in" ? "in_service" : ["booked", "confirmed"].includes(a.status) ? "checked_in" : null;

  const total = a.services.reduce((s, l) => s + l.finalPrice, 0);
  const st = data.clientStates[a.clientId];
  const history = st ? clientChips(reviveClientState(st), data.policy, now ?? new Date()).standing.history : [];
  const mins = (new Date(a.end).getTime() - new Date(a.start).getTime()) / 60000;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="appt-title"
        className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-surface p-5 sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="appt-title" className="text-xl font-bold">{a.clientName}</h2>
            <p className="text-sm text-muted">
              {formatDay(wallParts(new Date(a.start), view).date, { weekday: "long", month: "long", day: "numeric" })} · {formatTimeRange(new Date(a.start), new Date(a.end), view)} ({duration(mins)})
            </p>
            <p className="text-sm">
              {a.clientPhone && <a className="underline" href={`tel:${a.clientPhone}`}>{a.clientPhone}</a>}
              {a.clientPhone && " · "}
              <Link className="underline" href={`/app/clients/${a.clientId}`}>View client</Link>
            </p>
          </div>
          <button onClick={onClose} className="rounded-lg px-2 py-1 text-xl" aria-label="Close">×</button>
        </div>

        {chips.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{chips.map((c, i) => <StatusChip key={i} status={c.status} text={c.text} />)}</div>}

        {history.length > 0 && (
          <details className="mt-3 rounded-lg border border-line p-3 text-sm">
            <summary className="cursor-pointer font-semibold">Violation history ({history.length})</summary>
            <ul className="mt-2 space-y-1">
              {history.map((h) => (
                <li key={h.flag.id}>
                  {h.flag.type === "no_show" ? "No-show" : "Late cancellation"} — {formatDateTime(h.flag.appointmentStart, view)}
                  {h.flag.feeCharged ? ` · ${money(h.flag.feeCharged)} charged` : ""} ·{" "}
                  {h.state === "permanent" ? "permanent" : h.state === "active" ? `active${h.visitsRemaining !== null ? `, ${h.visitsRemaining} visits to clear` : ""}` : "cleared"}
                </li>
              ))}
            </ul>
          </details>
        )}

        <ul className="mt-4 divide-y divide-line rounded-lg border border-line">
          {a.services.map((s, i) => (
            <li key={i} className="flex items-start justify-between gap-3 px-3 py-2 text-sm">
              <span>
                {s.name}
                {s.discounts.map((d, j) => (
                  <span key={j} className="block text-xs text-muted">{d.label}: −{money(d.amount_cents)}</span>
                ))}
              </span>
              <span className="tabular-nums">
                {s.finalPrice !== s.listPrice && <s className="mr-1 text-muted">{money(s.listPrice)}</s>}
                {money(s.finalPrice)}
              </span>
            </li>
          ))}
          <li className="flex justify-between px-3 py-2 font-semibold">
            <span>Estimated total</span>
            <span className="tabular-nums">{money(total)}</span>
          </li>
        </ul>

        {a.depositRequired > 0 && (
          <p className="mt-3 text-sm">
            Deposit: {money(a.depositRequired)} — {a.depositPaid >= a.depositRequired ? "paid" : a.depositPaid > 0 ? `${money(a.depositPaid)} received` : "not received yet"}
            {a.status === "pending" && " · booking is pending until it arrives"}
          </p>
        )}
        {OPEN_STATUSES.has(a.status) && a.depositRequired > a.depositPaid && <DepositReceived a={a} data={data} onDone={onDepositDone} />}
        {a.notes && <p className="mt-3 whitespace-pre-wrap rounded-lg bg-background p-3 text-sm">{a.notes}</p>}
        {error && <p role="alert" className="mt-3 text-sm">{error}</p>}
        {["checked_in", "in_service"].includes(a.status) && <ProcessingTimer key={a.id} appointmentId={a.id} />}
        {OPEN_STATUSES.has(a.status) ? (
          <div className="mt-5 flex flex-wrap gap-2">
            {data.can.book && nextStatus && (
              <button disabled={saving} onClick={() => {
                setError(null);
                startSaving(async () => {
                  const result = await advanceAppointment(a.id, nextStatus);
                  if (result.ok) onStatusChanged();
                  else setError(result.error);
                });
              }} className="rounded-lg border border-muted px-4 py-2.5 font-semibold disabled:opacity-50">
                {nextStatus === "checked_in" ? "Check in" : "Start service"}
              </button>
            )}
            {data.can.checkout && <button onClick={() => onAction("checkout")} className="flex-1 rounded-lg bg-accent px-4 py-2.5 font-semibold text-on-accent">Check out</button>}
            {data.can.change && ["pending", "booked", "confirmed"].includes(a.status) && <button onClick={() => onAction("move")} className="rounded-lg border border-line px-4 py-2.5">Move</button>}
            {data.can.change && <button onClick={() => onAction("cancel")} className="rounded-lg border border-line px-4 py-2.5">Cancel</button>}
            {data.can.change && <button
              onClick={() => onAction("no_show")}
              disabled={!!now && now < new Date(a.start)}
              title={now && now < new Date(a.start) ? "Available once the appointment has started" : undefined}
              className="rounded-lg border border-line px-4 py-2.5 disabled:opacity-40"
            >
              No-show
            </button>}
          </div>
        ) : (
          <div className="mt-4 flex items-center justify-between gap-2 rounded-lg bg-background px-3 py-2 text-sm">
            <span className="font-semibold">{STATUS_LABEL[a.status] ?? a.status}</span>
            {a.status === "completed" && (
              <span className="flex gap-3">
                {data.can.surveys && <ShareSurveyButton appointmentId={a.id} className="underline" />}
                <Link href={`/app/receipt?appointment=${a.id}`} className="underline">Receipt</Link>
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function MonthGrid({ data, dates, monthFirst, href }: { data: CalendarData; dates: string[]; monthFirst: string; href: (d: string, v?: "day" | "week" | "month") => string }) {
  const tz = data.timezone;
  const view = useViewerZone(tz);
  const month = monthFirst.slice(0, 7);
  return (
    <div className="mt-4 overflow-hidden rounded-xl border border-line bg-surface">
      <div className="grid grid-cols-7 border-b border-line text-center text-xs font-semibold text-muted">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => <div key={d} className="py-2">{d}</div>)}
      </div>
      <div className="grid grid-cols-7">
        {dates.map((d) => {
          const inMonth = d.startsWith(month);
          const appts = data.appointments.filter((a) => wallParts(new Date(a.start), tz).date === d && a.status !== "cancelled");
          const closure = closureForDate(d, tz, data.holidays, data.daysOff);
          const closedDay = (closure && closure.kind !== "blocked_hours") || !data.hours[WEEKDAY_KEYS[weekday(d)]];
          return (
            <Link
              key={d}
              href={href(d, "day")}
              className={`min-h-24 border-b border-r border-line p-1.5 text-left text-xs hover:bg-background ${closedDay ? "bg-closed" : ""} ${inMonth ? "" : "opacity-45"}`}
              aria-label={`${formatDay(d, { weekday: "long", month: "long", day: "numeric" })}: ${appts.length} appointment${appts.length === 1 ? "" : "s"}${closure && closure.kind !== "blocked_hours" ? `, closed: ${closure.label}` : ""}`}
            >
              <span className={`inline-flex size-6 items-center justify-center rounded-full font-semibold ${d === data.today ? "bg-accent text-on-accent" : ""}`}>{Number(d.slice(8))}</span>
              {closure && closure.kind !== "blocked_hours" && <span className="block truncate font-semibold text-red-700 dark:text-red-300">{closure.label}</span>}
              {appts.slice(0, 3).map((a) => (
                <span key={a.id} className="mt-0.5 block truncate">
                  <span className="text-muted">{formatClock(new Date(a.start), view)}</span> {a.clientName}
                </span>
              ))}
              {appts.length > 3 && <span className="block text-muted">+{appts.length - 3} more</span>}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
