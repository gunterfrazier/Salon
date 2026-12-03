"use client";
import Link from "next/link";
import { StaffDialog } from "@/components/StaffDialog";
import { asDoneBy, defaultStylist, hoursFor, offersAll } from "@/lib/staff/stylists";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { StatusChip } from "@/components/StatusChip";
import { buildBooking, toBookable } from "@/lib/booking/build";
import type { CalendarData } from "@/lib/data/calendar-types";
import { reviveClientState, type ClientStateJSON } from "@/lib/data/clients-shared";
import { duration, fullName, money } from "@/lib/format";
import { suggestOrder } from "@/lib/schedule/plan";
import { formatClock, formatDay, formatTimeRange, isDateStr, parseHHMM, toHHMM, tzAbbrev, weekday, WEEKDAY_KEYS, zonedToUtc } from "@/lib/time/zone";
import { openTimes } from "@/lib/booking/overrides";
import { useViewerZone } from "@/lib/time/viewer";
import { clientChips, NEW_CLIENT_STATE } from "@/lib/ui/standing";
import { createAppointment, fetchClientState, openTimesFor, supplyFor, type BookingWarnings } from "./actions";
import { staffCanChangeDeposit } from "@/lib/policy/engine";
import { blockedDuring, closureForDate } from "@/lib/schedule/holidays";

const input = "w-full rounded-lg border border-line bg-background px-3 py-2.5 text-base";
const label = "block text-sm font-semibold";

export default function BookingSheet({
  initialStaffId, data, initialDate, initialTime, initialServiceIds, initialClientId, inboxThreadId, onClose, onSaved, loadTimes = openTimesFor,
}: {
  data: CalendarData; initialDate: string; initialTime: string; initialServiceIds?: string[]; initialClientId?: string | null; initialStaffId?: string | null; inboxThreadId?: string;
  onClose: () => void; onSaved: () => void;
  /** Where open times come from (the dev preview passes sample data). */
  loadTimes?: typeof openTimesFor;
}) {
  const tz = data.timezone;
  /** Display zone (this device's); dates, hours and the times sent to the server stay in the salon's `tz`. */
  const view = useViewerZone(tz);
  const [mode, setMode] = useState<"existing" | "new">(data.clients.length ? "existing" : "new");
  const [query, setQuery] = useState("");
  const [clientId, setClientId] = useState<string | null>(initialClientId ?? null);
  const [clientState, setClientState] = useState<ClientStateJSON | null>(initialClientId ? data.clientStates[initialClientId] ?? null : null);
  const [nc, setNc] = useState({ firstName: "", lastName: "", phone: "", email: "", smsOptIn: false });
  const [serviceIds, setServiceIds] = useState<string[]>(initialServiceIds ?? []);
  const [staffId, setStaffId] = useState<string | null>(initialStaffId ?? defaultStylist(data.stylists, data.viewStaff, data.me));
  const stylist = data.stylists.find((s) => s.id === staffId) ?? null;
  const [date, setDate] = useState(initialDate);
  const [time, setTime] = useState(initialTime);
  const [deposit, setDeposit] = useState("");
  const [waive, setWaive] = useState(false);
  const mayChangeDeposit = !inboxThreadId && !!data.can.deposits && staffCanChangeDeposit(data.policy);
  /** Open start times for the chosen day (soonest first), or null while loading. */
  const [slots, setSlots] = useState<{ times: string[]; closed: string | null; hours: [string, string] | null } | null>(null);
  const [slotsFor, setSlotsFor] = useState("");
  const [custom, setCustom] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [confirm, setConfirm] = useState<BookingWarnings | null>(null);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const [reviewed, setReviewed] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ id: string; deposit: number; date: string } | null>(null);
  const [refreshSlots, setRefreshSlots] = useState(0);
  const request = useRef<{ reviewKey: string; id: string } | null>(null);
  /** Dates (and blocked windows) the stylist has chosen to book anyway. */
  const [overridden, setOverridden] = useState<Set<string>>(new Set());
  const [prompt, setPrompt] = useState<{ key: string; label: string; kind: string } | null>(null);
  const dateInputId = "booking-date";

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);

  const svcById = useMemo(() => new Map(data.services.map((s) => [s.id, s])), [data.services]);
  const groups = useMemo(() => {
    const g = new Map<string, CalendarData["services"]>();
    for (const s of data.services) g.set(s.category, [...(g.get(s.category) ?? []), s]);
    return [...g.entries()];
  }, [data.services]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const digits = q.replace(/\D/g, "");
    return data.clients
      .filter((c) => !q || fullName(c.firstName, c.lastName).toLowerCase().includes(q) || (digits.length >= 3 && (c.phone ?? "").replace(/\D/g, "").includes(digits)))
      .slice(0, 8);
  }, [query, data.clients]);
  const chosen = data.clients.find((c) => c.id === clientId) ?? null;

  // Pre-filled client (from Find a time / rebooking): load their standing.
  useEffect(() => {
    if (initialClientId && !data.clientStates[initialClientId]) fetchClientState(initialClientId).then(setClientState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [supply, setSupply] = useState<string[]>([]);
  useEffect(() => {
    if (initialClientId) supplyFor(initialClientId).then(setSupply);
  }, [initialClientId]);

  async function pickClient(id: string) {
    setClientId(id);
    setSupply([]);
    supplyFor(id).then(setSupply);
    setClientState(data.clientStates[id] ?? null);
    if (!data.clientStates[id]) setClientState(await fetchClientState(id));
  }

  const state = mode === "existing" && clientState ? reviveClientState(clientState) : NEW_CLIENT_STATE;
  const minutes = /^\d{1,2}:\d{2}$/.test(time) ? parseHHMM(time) : null;

  // Open times for the chosen day, stylist and services.
  const slotKey = `${date}|${staffId ?? ""}|${serviceIds.join(",")}|${refreshSlots}`;
  useEffect(() => {
    if (!isDateStr(date)) return;
    let live = true;
    loadTimes({ date, staffId, serviceIds })
      .then((r) => {
        if (!live) return;
        setSlots(r.ok ? { times: r.times, closed: r.closed, hours: r.hours } : { times: [], closed: null, hours: null });
        setSlotsFor(slotKey);
      })
      .catch(() => {
        if (!live) return;
        setSlots(null);
        setSlotsFor(slotKey);
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slotKey]);
  const loadingSlots = slotsFor !== slotKey;
  const timeIsOpen = !!slots && slots.times.includes(time);

  const preview = useMemo(() => {
    if (!serviceIds.length || minutes === null || !isDateStr(date)) return null;
    const depositCents = deposit.trim() === "" ? undefined : Math.round(Number(deposit) * 100);
    const depositOverride = mayChangeDeposit ? (waive ? ("waive" as const) : ("amount" as const)) : undefined;
    try {
      return buildBooking({
        services: asDoneBy(serviceIds.map((id) => toBookable(svcById.get(id)!)), stylist),
        start: zonedToUtc(date, minutes, tz),
        rules: data.rules,
        policy: data.policy,
        client: state,
        now: new Date(),
        depositCents: Number.isFinite(depositCents) ? depositCents : undefined,
        depositOverride,
      });
    } catch {
      return null;
    }
  }, [serviceIds, stylist, minutes, date, deposit, waive, mayChangeDeposit, svcById, tz, data.rules, data.policy, state]);

  // Scheduled closures: holidays, days off, blocked hours.
  const dayClosure = isDateStr(date) ? closureForDate(date, tz, data.holidays, data.daysOff) : null;
  const blocked = preview ? blockedDuring(preview.plan.start, preview.plan.end, data.daysOff) : null;
  const closure =
    dayClosure && dayClosure.kind !== "blocked_hours"
      ? { key: `day:${date}`, label: dayClosure.label, kind: dayClosure.kind }
      : blocked
        ? { key: `block:${blocked.id}`, label: blocked.reason || "Blocked time", kind: "blocked_hours" }
        : null;
  const closureOk = !closure || overridden.has(closure.key);

  // Ask as soon as a closed day is picked (once per day).
  useEffect(() => {
    if (!inboxThreadId && dayClosure && dayClosure.kind !== "blocked_hours" && !overridden.has(`day:${date}`)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPrompt({ key: `day:${date}`, label: dayClosure.label, kind: dayClosure.kind });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);

  // Heads-ups (the server makes the final call on overlaps).
  const notices: string[] = [];
  if (preview && minutes !== null) {
    const hours = hoursFor(stylist, data.hours)[WEEKDAY_KEYS[weekday(date)]];
    const endMin = minutes + preview.plan.totalMinutes;
    if (!hours) notices.push(`You're closed on ${formatDay(date, { weekday: "long" })}s.`);
    else if (minutes < parseHHMM(hours[0]) || endMin > parseHHMM(hours[1])) notices.push(`Runs outside your hours (${formatTimeRange(zonedToUtc(date, parseHHMM(hours[0]), tz), zonedToUtc(date, parseHHMM(hours[1]), tz), view)}).`);
    const mine = preview.payload.services.flatMap((s) => s.busy);
    if (stylist && !offersAll(stylist, serviceIds)) notices.push(`${stylist.name} doesn't offer all of these services.`);
    const clash = data.appointments.filter((a) => a.staffId === staffId).some((a) =>
      a.busy.some((b) => mine.some((m) => new Date(m.start) < new Date(b.end) && new Date(b.start) < new Date(m.end))),
    );
    if (clash) notices.push("Overlaps another appointment's hands-on time.");
    if (closure) notices.push(closure.kind === "blocked_hours" ? `During blocked time: ${closure.label}.` : `The salon is scheduled to be closed: ${closure.label}.`);
  }

  const toggle = (id: string) => setServiceIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  const move = (i: number, d: -1 | 1) =>
    setServiceIds((ids) => {
      const j = i + d;
      if (j < 0 || j >= ids.length) return ids;
      const next = [...ids];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  const suggested = () => setServiceIds((ids) => suggestOrder(ids.map((id) => toBookable(svcById.get(id)!)), data.stages).map((s) => s.id));

  const reviewKey = JSON.stringify([date, time, staffId, serviceIds, preview?.priced.total, preview?.depositCents, preview?.plan.totalMinutes]);

  function save(confirmed: { outsideHours?: boolean; overlap?: boolean } = {}) {
    setError(null);
    setConfirm(null);
    if (inboxThreadId && (!preview || !clientState || reviewed !== reviewKey || loadingSlots || !timeIsOpen || closure)) return;
    if (closure && !closureOk) return setPrompt(closure);
    if (inboxThreadId && request.current?.reviewKey !== reviewKey) request.current = { reviewKey, id: crypto.randomUUID() };
    const requestId = request.current?.id;
    startSaving(async () => {
      const res = await createAppointment({
        clientId: mode === "existing" ? clientId ?? undefined : undefined,
        newClient: mode === "new" ? nc : undefined,
        serviceIds,
        staffId,
        date,
        time,
        depositCents: preview?.deposit.required && !waive ? preview.depositCents : undefined,
        waiveDeposit: !!preview?.deposit.required && waive,
        notes,
        confirmClosed: !!closure && closureOk,
        confirmOutsideHours: confirmed.outsideHours,
        confirmOverlap: confirmed.overlap,
        inbox: inboxThreadId && requestId && preview ? {
          threadId: inboxThreadId, requestId, total: preview.priced.total, deposit: preview.depositCents, minutes: preview.plan.totalMinutes,
        } : undefined,
      });
      if (res.ok) {
        if (inboxThreadId) setReceipt({ id: res.appointmentId, deposit: preview?.depositCents ?? 0, date });
        else onSaved();
      }
      else if (res.confirm) setConfirm(res.confirm);
      else if (res.closed) setPrompt({ key: closure?.key ?? `day:${date}`, label: res.closed.label, kind: res.closed.kind });
      else {
        setError(res.error);
        if (inboxThreadId) setRefreshSlots((count) => count + 1);
      }
    });
  }

  const canSave = !!preview && preview.errors.length === 0 && (mode === "new" ? nc.firstName.trim() !== "" : !!clientId) && !saving && (!inboxThreadId || reviewed === reviewKey && !!clientState && !loadingSlots && timeIsOpen && !closure && !!stylist && offersAll(stylist, serviceIds));
  const standingChips = mode === "existing" && clientState ? clientChips(state, data.policy, new Date()).chips : mode === "new" ? [{ status: "new_client" as const }] : [];

  if (receipt && inboxThreadId) {
    return (
      <StaffDialog title="Inbox booking saved" onClose={onClose}>
        <p className="mb-3 text-sm" role="status">{receipt.deposit > 0
          ? `A ${money(receipt.deposit)} deposit is required to confirm this appointment.`
          : "The appointment is on the calendar."}</p>
        <div className="flex flex-wrap gap-2">
          <Link href={`/app/inbox?t=${inboxThreadId}`} className="staff-primary">Return to conversation</Link>
          <Link href={`/app/calendar?date=${receipt.date}&appointment=${receipt.id}`} className="staff-control">View appointment</Link>
        </div>
      </StaffDialog>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="book-title"
        className="flex max-h-[calc(100dvh-1rem)] w-full max-w-2xl flex-col rounded-t-2xl border border-line bg-surface shadow-xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between shrink-0 border-b border-line px-4 py-3 sm:px-5">
          <h2 id="book-title" className="text-lg font-bold">{inboxThreadId ? "Review Inbox booking" : "New appointment"}</h2>
          <button onClick={onClose} className="rounded-lg px-2 py-1 text-xl" aria-label="Close">×</button>
        </div>

        <div className="space-y-6 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">
          {inboxThreadId && <p className="text-sm text-muted">Verify the client and review the appointment with them. The opening is checked again when you book.</p>}
          {/* Client */}
          {data.stylists.length > 1 && (
            <section className="space-y-2">
              <label className={label} htmlFor="booking-stylist">Stylist</label>
              <select
                id="booking-stylist"
                className="w-full rounded-lg border border-line bg-background px-3 py-2.5 text-base"
                value={staffId ?? ""}
                disabled={!data.can.all}
                onChange={(e) => setStaffId(e.target.value)}
              >
                {data.stylists.map((s) => <option key={s.id} value={s.id}>{s.name}{s.title ? ` · ${s.title}` : ""}</option>)}
              </select>
            </section>
          )}

          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <span className={label}>Client</span>
              {!inboxThreadId && <button type="button" className="text-sm underline" onClick={() => setMode(mode === "existing" ? "new" : "existing")}>
                {mode === "existing" ? "+ New client" : "Choose existing client"}
              </button>}
            </div>
            {mode === "existing" ? (
              chosen ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line p-3">
                  <div>
                    <p className="font-semibold">{fullName(chosen.firstName, chosen.lastName)}</p>
                    <p className="text-sm text-muted">{chosen.phone ?? chosen.email ?? ""}</p>
                  </div>
                  {!inboxThreadId && <button type="button" className="text-sm underline" onClick={() => { setClientId(null); setClientState(null); }}>Change</button>}
                </div>
              ) : (
                <>
                  <input className={input} placeholder="Search by name or phone" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search clients" />
                  <ul className="divide-y divide-line rounded-lg border border-line">
                    {matches.map((c) => (
                      <li key={c.id}>
                        <button type="button" onClick={() => pickClient(c.id)} className="flex w-full justify-between gap-2 px-3 py-2.5 text-left hover:bg-background">
                          <span>{fullName(c.firstName, c.lastName)}</span>
                          <span className="text-sm text-muted">{c.phone ?? ""}</span>
                        </button>
                      </li>
                    ))}
                    {matches.length === 0 && <li className="px-3 py-2.5 text-sm text-muted">No matches. Use “+ New client”.</li>}
                  </ul>
                </>
              )
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                <input className={input} placeholder="First name *" value={nc.firstName} onChange={(e) => setNc({ ...nc, firstName: e.target.value })} aria-label="First name" autoComplete="off" />
                <input className={input} placeholder="Last name" value={nc.lastName} onChange={(e) => setNc({ ...nc, lastName: e.target.value })} aria-label="Last name" autoComplete="off" />
                <input className={input} placeholder="Mobile phone" inputMode="tel" value={nc.phone} onChange={(e) => setNc({ ...nc, phone: e.target.value })} aria-label="Phone" autoComplete="off" />
                <input className={input} placeholder="Email" inputMode="email" value={nc.email} onChange={(e) => setNc({ ...nc, email: e.target.value })} aria-label="Email" autoComplete="off" />
                <label className="flex items-center gap-2 text-sm sm:col-span-2">
                  <input type="checkbox" className="h-4 w-4" checked={nc.smsOptIn} onChange={(e) => setNc({ ...nc, smsOptIn: e.target.checked })} />
                  OK to text appointment reminders
                </label>
              </div>
            )}
            {standingChips.length > 0 && <div className="flex flex-wrap gap-1.5">{standingChips.map((c, i) => <StatusChip key={i} status={c.status} text={"text" in c ? c.text : undefined} />)}</div>}
            {mode === "existing" && supply.length > 0 && (
              <div role="note" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
                <p className="font-semibold">Check your color stock</p>
                <ul className="mt-1 list-disc pl-5">
                  {supply.map((w) => <li key={w}>{w}</li>)}
                </ul>
              </div>
            )}
          </section>

          {/* Services */}
          <section className="space-y-2">
            <span className={label}>Services</span>
            {serviceIds.length > 0 && (
              <ol className="space-y-1">
                {serviceIds.map((id, i) => (
                  <li key={id} className="flex items-center gap-2 rounded-lg bg-background px-3 py-2 text-sm">
                    <span className="w-5 text-muted">{i + 1}.</span>
                    <span className="flex-1">{svcById.get(id)?.name}</span>
                    <button type="button" aria-label="Move up" onClick={() => move(i, -1)} className="px-2">↑</button>
                    <button type="button" aria-label="Move down" onClick={() => move(i, 1)} className="px-2">↓</button>
                    <button type="button" aria-label="Remove" onClick={() => toggle(id)} className="px-2">×</button>
                  </li>
                ))}
                {serviceIds.length > 1 && (
                  <button type="button" onClick={suggested} className="text-sm underline">Use suggested order</button>
                )}
              </ol>
            )}
            <div className="space-y-3">
              {groups.map(([cat, list]) => (
                <div key={cat}>
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">{cat}</p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {list.map((s) => {
                      const on = serviceIds.includes(s.id);
                      // The chosen stylist's own price, and whether they offer it at all.
                      const cents = stylist?.own[s.id]?.price ?? s.price_cents;
                      const offered = !stylist || offersAll(stylist, [s.id]);
                      return (
                        <button
                          key={s.id}
                          type="button"
                          aria-pressed={on}
                          disabled={!!inboxThreadId && !offered && !on}
                          onClick={() => toggle(s.id)}
                          title={offered ? undefined : `${stylist?.name} doesn't offer this`}
                          className={`rounded-full border px-3 py-1.5 text-sm ${on ? "border-accent bg-accent text-on-accent" : "border-line"} ${offered || on ? "" : "opacity-45"}`}
                        >
                          {s.name} <span className={on ? "" : "text-muted"}>{money(cents)}{s.price_type === "starting_at" ? "+" : ""}</span>
                          {!offered && <span className="sr-only"> (not offered by {stylist?.name})</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* When */}
          <section className="space-y-2">
            <label className="block max-w-xs space-y-1">
              <span className={label}>Date</span>
              <input id={dateInputId} type="date" min={inboxThreadId ? data.today : undefined} className={input} value={date} onChange={(e) => { setDate(e.target.value); setShowAll(false); }} required />
            </label>
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className={label}>
                  Open times{serviceIds.length ? ` for ${duration(preview?.plan.totalMinutes ?? 0) || "these services"}` : ""} ({tzAbbrev(isDateStr(date) ? zonedToUtc(date, 12 * 60, tz) : new Date(), view)})
                </span>
                {slots?.hours && <span className="text-xs text-muted">{stylist ? `${stylist.name.split(" ")[0]}'s` : "Your"} hours: {formatClock(zonedToUtc(date, parseHHMM(slots.hours[0]), tz), view)} – {formatClock(zonedToUtc(date, parseHHMM(slots.hours[1]), tz), view)}</span>}
              </div>
              {loadingSlots && (inboxThreadId || !slots) ? (
                <p className="text-sm text-muted">Finding open times…</p>
              ) : slots?.closed ? (
                <p className="text-sm text-muted">Scheduled to be closed: {slots.closed}. {inboxThreadId ? "Pick another day." : "Pick another day, or set a time below."}</p>
              ) : slots && slots.times.length ? (
                <div className={`flex flex-wrap gap-1.5 ${loadingSlots ? "opacity-50" : ""}`} role="listbox" aria-label="Open start times">
                  {(showAll ? slots.times : slots.times.slice(0, 16)).map((t) => (
                    <button
                      key={t}
                      type="button"
                      role="option"
                      aria-selected={time === t && !custom}
                      onClick={() => { setTime(t); setCustom(false); }}
                      className={`rounded-full border px-3 py-1.5 text-sm tabular-nums ${time === t && !custom ? "border-accent bg-accent text-on-accent" : "border-line hover:bg-background"}`}
                    >
                      {formatClock(zonedToUtc(date, parseHHMM(t), tz), view)}
                    </button>
                  ))}
                  {!showAll && slots.times.length > 16 && (
                    <button type="button" className="rounded-full px-3 py-1.5 text-sm underline" onClick={() => setShowAll(true)}>+{slots.times.length - 16} more</button>
                  )}
                </div>
              ) : (
                <p className="text-sm text-muted">
                  {slots?.hours ? "No open times left this day" : `${stylist ? stylist.name.split(" ")[0] : "You"} ${stylist ? "doesn't" : "don't"} usually work this day`}
                  {serviceIds.length ? " for these services" : ""}. {inboxThreadId ? "Pick another day." : "Pick another day, or set a time below."}
                </p>
              )}
              {inboxThreadId && <button type="button" className="staff-control" disabled={loadingSlots} onClick={() => setRefreshSlots((count) => count + 1)}>Refresh openings</button>}
              {!inboxThreadId && <button type="button" className="text-sm underline" onClick={() => setCustom(!custom)} aria-expanded={custom || (!!time && !timeIsOpen)}>
                {custom || (!!time && !timeIsOpen && !loadingSlots) ? "Hide other time" : "Other time (outside hours or double-book)"}
              </button>}
              {!inboxThreadId && (custom || (!!time && !timeIsOpen && !loadingSlots)) && (
                <label className="block max-w-xs space-y-1">
                  <span className="text-sm text-muted">Start time{view !== tz ? ` (salon time, ${tzAbbrev(isDateStr(date) ? zonedToUtc(date, 12 * 60, tz) : new Date(), tz)})` : ""}</span>
                  <input type="time" step={300} className={input} value={time} onChange={(e) => { setTime(e.target.value); setCustom(true); }} />
                  {!data.can.override && <span className="block text-xs text-muted">Your access only allows open times.</span>}
                </label>
              )}
            </div>
          </section>

          {/* Preview */}
          {preview && (
            <section className="space-y-3 rounded-xl border border-line p-4">
              <p className="font-semibold">
                {formatTimeRange(preview.plan.start, preview.plan.end, view)} · {duration(preview.plan.totalMinutes)}
              </p>
              {preview.plan.openGaps.length > 0 && (
                <p className="text-sm text-muted">
                  Open while processing: {preview.plan.openGaps.map((g) => formatTimeRange(g.start, g.end, view)).join(", ")}
                </p>
              )}
              <ul className="divide-y divide-line text-sm">
                {preview.priced.lines.map((l, i) => (
                  <li key={i} className="flex justify-between gap-3 py-1.5">
                    <span>
                      {l.name}
                      {l.discounts.map((d, j) => <span key={j} className="block text-xs text-muted">{d.label}: −{money(d.amount)}</span>)}
                    </span>
                    <span className="tabular-nums">
                      {l.finalPrice !== l.listPrice && <s className="mr-1 text-muted">{money(l.listPrice)}</s>}
                      {money(l.finalPrice)}
                    </span>
                  </li>
                ))}
                <li className="flex justify-between py-1.5 font-semibold">
                  <span>Estimated total</span>
                  <span className="tabular-nums">{money(preview.priced.total)}{preview.plan.priceMayVary ? "+" : ""}</span>
                </li>
              </ul>

              {preview.deposit.required && (
                <div className="space-y-2 rounded-lg bg-background p-3 text-sm">
                  <p className="font-semibold">
                    Deposit required{preview.deposit.reasons.includes("flagged_client") ? " (flagged client: full price)" : preview.deposit.reasons.includes("new_client") ? " (new client)" : ""}
                  </p>
                  {mayChangeDeposit && (
                    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Deposit">
                      {[[false, "Require a deposit"], [true, "Don't require one"]].map(([v, l]) => (
                        <button key={String(v)} type="button" role="radio" aria-checked={waive === v} onClick={() => setWaive(v as boolean)} className={`rounded-full border px-3 py-1.5 ${waive === v ? "border-accent bg-accent text-on-accent" : "border-line"}`}>{l as string}</button>
                      ))}
                    </div>
                  )}
                  {inboxThreadId ? <p>{money(preview.depositCents)} due to confirm.</p> : waive ? (
                    <p className="text-muted">No deposit for this booking. It&rsquo;s noted on the appointment.</p>
                  ) : (
                  <label className="flex flex-wrap items-center gap-2">
                    <span>$</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min={mayChangeDeposit ? 0 : preview.deposit.minimum / 100}
                      max={preview.deposit.maximum / 100}
                      className={`${input} max-w-[10rem]`}
                      value={deposit === "" ? (preview.depositCents / 100).toFixed(2) : deposit}
                      onChange={(e) => setDeposit(e.target.value)}
                      aria-label="Deposit amount"
                    />
                    <span className="text-muted">{mayChangeDeposit ? `Policy: ${money(preview.deposit.minimum)} – ${money(preview.deposit.maximum)}` : `${money(preview.deposit.minimum)} – ${money(preview.deposit.maximum)}`}</span>
                  </label>
                  )}
                  {!waive && preview.depositOverridden && <p className="text-xs text-amber-800 dark:text-amber-200">Below the policy minimum of {money(preview.deposit.minimum)}.</p>}
                  {!inboxThreadId && <p className="text-xs text-muted">Collecting deposits online comes with payments. For now it&rsquo;s recorded and shown on the calendar.</p>}
                </div>
              )}

              {[...preview.plan.warnings.filter((w) => w.kind === "already_included").map((w) => w.message), ...notices].map((n) => (
                <p key={n} className="rounded-lg bg-amber-100 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">{n}</p>
              ))}
              {preview.errors.map((e) => (
                <p key={e} className="rounded-lg bg-red-100 px-3 py-2 text-sm text-red-900 dark:bg-red-950 dark:text-red-200" role="alert">{e}</p>
              ))}
            </section>
          )}

          {inboxThreadId && !clientState && <p role="status" className="text-sm text-muted">Loading the client’s booking policy…</p>}
          {inboxThreadId && clientState && preview && timeIsOpen && !loadingSlots && !closure && (
            <label className="flex items-start gap-2 rounded-xl border border-line p-3 text-sm">
              <input type="checkbox" className="mt-0.5 size-5 shrink-0" checked={reviewed === reviewKey} onChange={(event) => setReviewed(event.target.checked ? reviewKey : null)} />
              I verified the client and they approved the time, quote and any deposit.
            </label>
          )}
          <label className="block space-y-1">
            <span className={label}>Notes</span>
            <textarea className={input} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional" />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 shrink-0 border-t border-line px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
          <p className="text-sm text-red-700 dark:text-red-300" role="alert">{error}</p>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="rounded-lg px-4 py-2.5">Cancel</button>
            <button type="button" disabled={!canSave} onClick={() => save()} className="rounded-lg bg-accent px-4 py-2.5 font-semibold text-on-accent disabled:opacity-40">
              {saving ? "Saving…" : inboxThreadId ? "Confirm booking" : "Book appointment"}
            </button>
          </div>
        </div>
      </div>
      {confirm && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4" onClick={(e) => e.stopPropagation()}>
          <div role="alertdialog" aria-modal="true" aria-labelledby="ovr-title" className="w-full max-w-sm rounded-2xl bg-surface p-5 shadow-xl">
            <h3 id="ovr-title" className="text-lg font-bold">{confirm.overlap && confirm.outsideHours ? "Outside hours and double-booked" : confirm.overlap ? "This double-books" : "Outside working hours"}</h3>
            <ul className="mt-2 space-y-1 text-sm">
              {confirm.outsideHours && <li>{confirm.outsideHours}</li>}
              {confirm.overlap && <li>{confirm.overlap}</li>}
            </ul>
            {data.can.override ? (
              <p className="mt-2 text-sm text-muted">Book it anyway?</p>
            ) : (
              <p className="mt-2 text-sm font-semibold">Your access doesn&rsquo;t allow this. Pick an open time, or ask a manager to book it.</p>
            )}
            <div className="mt-4 flex flex-col gap-2 sm:flex-row-reverse">
              {data.can.override && (
                <button autoFocus className="rounded-lg bg-accent px-4 py-2.5 font-semibold text-on-accent" onClick={() => save({ outsideHours: !!confirm.outsideHours, overlap: !!confirm.overlap })}>
                  Book anyway
                </button>
              )}
              <button className="rounded-lg border border-line px-4 py-2.5" onClick={() => setConfirm(null)}>Pick another time</button>
            </div>
          </div>
        </div>
      )}
      {prompt && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4" onClick={(e) => e.stopPropagation()}>
          <div role="alertdialog" aria-modal="true" aria-labelledby="closed-title" aria-describedby="closed-desc" className="w-full max-w-sm rounded-2xl bg-surface p-5 shadow-xl">
            <h3 id="closed-title" className="text-lg font-bold">
              {prompt.kind === "blocked_hours" ? "That time is blocked off" : "Scheduled to be closed"}
            </h3>
            <p id="closed-desc" className="mt-2 text-sm">
              {prompt.kind === "blocked_hours" ? (
                <>You blocked this time on {formatDay(date, { weekday: "long", month: "short", day: "numeric" })} ({prompt.label}).</>
              ) : (
                <>
                  {data.businessName} is scheduled to be closed on <strong>{formatDay(date, { weekday: "long", month: "short", day: "numeric" })}</strong> ({prompt.label}).
                </>
              )}{" "}
              Do you want to book this appointment anyway?
            </p>
            <div className="mt-4 flex flex-col gap-2 sm:flex-row-reverse">
              <button
                autoFocus
                className="rounded-lg bg-accent px-4 py-2.5 font-semibold text-on-accent"
                onClick={() => {
                  setOverridden((o) => new Set(o).add(prompt.key));
                  setPrompt(null);
                }}
              >
                Book this day anyway
              </button>
              <button
                className="rounded-lg border border-line px-4 py-2.5"
                onClick={() => {
                  setPrompt(null);
                  setTimeout(() => (document.getElementById(dateInputId) as HTMLInputElement | null)?.focus(), 0);
                }}
              >
                Pick another day
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


/** Open times worked out in the browser from the calendar's own data (dev preview only). */
export function sampleTimes(data: CalendarData): typeof openTimesFor {
  return async ({ date, staffId, serviceIds }) => {
    const stylist = data.stylists.find((s) => s.id === staffId) ?? data.stylists[0] ?? null;
    const hours = hoursFor(stylist, data.hours);
    const svc = new Map(data.services.map((s) => [s.id, s]));
    const busy = data.appointments
      .filter((a) => a.staffId === (stylist?.id ?? a.staffId))
      .flatMap((a) => a.busy.map((b) => ({ start: new Date(b.start), end: new Date(b.end) })));
    const h = hours[WEEKDAY_KEYS[weekday(date)]] ?? null;
    const times = openTimes({ date, tz: data.timezone, hours, services: asDoneBy(serviceIds.filter((id) => svc.has(id)).map((id) => toBookable(svc.get(id)!)), stylist), busy, now: new Date(`${data.today}T06:00:00Z`), stepMinutes: 15 });
    return { ok: true, times: times.map(toHHMM), closed: null, hours: h };
  };
}
