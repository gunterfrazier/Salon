"use client";

import { StaffPageHeader } from "@/components/StaffPageHeader";
import Link from "next/link";
import { useState, useTransition } from "react";
import type { ClockSettings } from "@/lib/clock/rules";
import { addDays, formatDay } from "@/lib/time/zone";
import { clockFor, clockIn, clockOut, deleteEntry, editEntry, requestFix, saveClockSettings } from "./actions";

export interface Row {
  id: string;
  staffId: string;
  name: string;
  date: string;
  in: string;
  out: string | null;
  minutes: number | null;
  offSite: boolean;
  overridden: boolean;
  edited: boolean;
  note: string | null;
}

const input = "w-full rounded-lg border border-line bg-background px-3 py-2 text-base";
const btn = "staff-control";
const primary = "staff-primary w-full px-6 py-5 text-xl";
const hm = (m: number) => `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}`;
const t12 = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

/** Where the phone is right now (asked only at the moment of clocking in or out). */
function locate(): Promise<{ lat: number; lng: number; accuracy: number } | null> {
  if (typeof navigator === "undefined" || !navigator.geolocation) return Promise.resolve(null);
  return new Promise((resolve) =>
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    ),
  );
}

export default function ClockView(p: {
  me: string;
  manage: boolean;
  settings: ClockSettings;
  hasAddress: boolean;
  open: string | null;
  shiftsToday: string[];
  week: string;
  thisWeek: string;
  today: string;
  onClock: { id: string; staffId: string; name: string; since: string; sinceDate: string; offSite: boolean }[];
  rows: Row[];
  totals: { staffId: string; name: string; minutes: number; overtimeMinutes: number }[];
  people: { id: string; name: string }[];
}) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [why, setWhy] = useState("");
  const [askWhy, setAskWhy] = useState(false);

  const punch = () =>
    start(async () => {
      setMsg("Checking your location…");
      const fix = await locate();
      const r = await (p.open ? clockOut : clockIn)(fix, why || undefined);
      if (r.ok) {
        setMsg(r.message ?? null);
        setWhy("");
        setAskWhy(false);
      } else {
        setMsg(r.error);
        if (r.needsNote) setAskWhy(true);
      }
    });

  const mineRows = p.rows.filter((r) => r.staffId === p.me);
  const myTotal = p.totals.find((t) => t.staffId === p.me);

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-4">
      <StaffPageHeader title="Time clock" description={<>Clock in and out at the salon. Your phone&apos;s location is checked only at that moment, never during your shift.</>} />

      {!p.settings.on ? (
        <p className="rounded-xl border border-line bg-surface p-4 text-sm">The time clock is off for this salon.{p.manage ? " Turn it on in the settings below." : " Ask a manager if you should be clocking in."}</p>
      ) : (
        <section className="space-y-3 rounded-2xl border border-line bg-surface p-4">
          <p className="text-lg">{p.open ? <>You&apos;re <strong>clocked in</strong> since {t12(p.open)}.</> : "You're not clocked in."}</p>
          {p.shiftsToday.length > 0 && <p className="text-sm text-muted">Your shift today: {p.shiftsToday.map((s) => s.replace(/(\d\d:\d\d)/g, (x) => t12(x))).join(", ")}</p>}
          {askWhy && (
            <label className="block text-sm">
              <span className="font-semibold">Note</span>
              <input value={why} onChange={(e) => setWhy(e.target.value)} placeholder="e.g. Working the bridal event off-site" className={input} />
            </label>
          )}
          <button onClick={punch} disabled={pending} className={primary}>{pending ? "One moment…" : p.open ? "Clock out" : "Clock in"}</button>
          {msg && <p role="status" className="staff-filter text-sm font-semibold">{msg}</p>}
          {myTotal && <p className="text-sm text-muted">This week: {hm(myTotal.minutes)}{myTotal.overtimeMinutes ? ` (${hm(myTotal.overtimeMinutes)} overtime)` : ""}</p>}
        </section>
      )}

      {p.manage && p.settings.on && <OnClockNow onClock={p.onClock} people={p.people} today={p.today} />}

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">{p.manage ? "Timesheets" : "Your hours"}</h2>
          <nav className="flex flex-wrap gap-2" aria-label="Week">
            <Link href={`/app/clock?week=${addDays(p.week, -7)}`} className={btn}>‹ Earlier</Link>
            {p.week !== p.thisWeek && <Link href="/app/clock" className={btn}>This week</Link>}
            <Link href={`/app/clock?week=${addDays(p.week, 7)}`} className={btn}>Later ›</Link>
          </nav>
        </div>
        <p className="text-sm text-muted">
          Week of {formatDay(p.week, { month: "long", day: "numeric" })}
          {p.manage && <> · <a href={`/app/clock/export?week=${p.week}`} className="underline">Download timesheets (CSV)</a></>}
        </p>
        {p.manage && p.totals.length > 0 && (
          <ul className="flex flex-wrap gap-2 text-sm">
            {p.totals.map((t) => <li key={t.staffId} className="rounded-lg border border-line bg-surface px-3 py-1.5"><strong>{t.name.split(" ")[0]}</strong> {hm(t.minutes)}{t.overtimeMinutes ? ` · ${hm(t.overtimeMinutes)} OT` : ""}</li>)}
          </ul>
        )}
        <ul className="space-y-2">
          {(p.manage ? p.rows : mineRows).map((r) => <EntryRow key={r.id} r={r} manage={p.manage} showName={p.manage} />)}
          {(p.manage ? p.rows : mineRows).length === 0 && <li className="rounded-xl border border-line bg-surface p-3 text-sm text-muted">No hours this week.</li>}
        </ul>
      </section>

      {p.manage && <SettingsForm initial={p.settings} hasAddress={p.hasAddress} />}
    </main>
  );
}

function OnClockNow({ onClock, people, today }: { onClock: { id: string; staffId: string; name: string; since: string; sinceDate: string; offSite: boolean }[]; people: { id: string; name: string }[]; today: string }) {
  const [pending, start] = useTransition();
  const [who, setWho] = useState("");
  const [why, setWhy] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const off = people.filter((x) => !onClock.some((r) => r.staffId === x.id));
  const run = (staffId: string, dir: "in" | "out") => start(async () => {
    const r = await clockFor(staffId, dir, why);
    setMsg(r.ok ? (dir === "in" ? "Clocked in." : "Clocked out.") : r.error);
    if (r.ok) setWhy("");
  });
  return (
    <section className="space-y-2 rounded-2xl border border-line bg-surface p-4">
      <h2 className="text-lg font-semibold">On the clock now</h2>
      {onClock.length ? (
        <ul className="space-y-1 text-sm">
          {onClock.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-2">
              <span><strong>{r.name}</strong> since {r.sinceDate !== today ? `${formatDay(r.sinceDate, { weekday: "short" })} ` : ""}{t12(r.since)}{r.offSite ? " · clocked in away from the salon" : ""}</span>
              <button disabled={pending} onClick={() => run(r.staffId, "out")} className={btn}>Clock out</button>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted">No one.</p>}
      <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
        <select value={who} onChange={(e) => setWho(e.target.value)} className={input} aria-label="Clock someone in">
          <option value="">Clock someone in…</option>
          {off.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
        <input value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Note (required), e.g. phone died" className={input} aria-label="Note" />
        <button disabled={pending || !who} onClick={() => run(who, "in")} className={btn}>Clock in</button>
      </div>
      {msg && <p role="status" className="staff-filter text-sm font-semibold">{msg}</p>}
    </section>
  );
}

function EntryRow({ r, manage, showName }: { r: Row; manage: boolean; showName: boolean }) {
  const [editing, setEditing] = useState(false);
  const [date, setDate] = useState(r.date);
  const [tin, setIn] = useState(r.in);
  const [tout, setOut] = useState(r.out ?? "");
  const [why, setWhy] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <li className="rounded-xl border border-line bg-surface p-3 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span>
          {showName && <strong>{r.name} · </strong>}
          {formatDay(r.date, { weekday: "short", month: "short", day: "numeric" })}: {t12(r.in)} – {r.out ? t12(r.out) : "now"}
        </span>
        <span className="tabular-nums">{r.minutes !== null ? hm(r.minutes) : "on the clock"}</span>
      </div>
      {(r.offSite || r.overridden || r.edited || r.note) && (
        <p className="mt-1 text-muted">
          {[r.offSite && "away from the salon", r.overridden && "manager OK'd", r.edited && "edited", r.note].filter(Boolean).join(" · ")}
        </p>
      )}
      {!editing && <button onClick={() => { setEditing(true); setSent(null); }} className="mt-1 underline">{manage ? "Fix" : "Ask to fix"}</button>}
      {sent && <p role="status" className="mt-1 font-semibold">{sent}</p>}
      {editing && (
        <div className="mt-2 space-y-2">
          <div className="grid grid-cols-3 gap-2">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={input} aria-label="Date" />
            <input type="time" value={tin} onChange={(e) => setIn(e.target.value)} className={input} aria-label="Clock in" />
            <input type="time" value={tout} onChange={(e) => setOut(e.target.value)} className={input} aria-label="Clock out" />
          </div>
          <input value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Reason (required), e.g. forgot to clock out" className={input} aria-label="Reason" />
          {err && <p role="alert" className="staff-error font-semibold">{err}</p>}
          <div className="flex flex-wrap gap-2">
            {manage ? (
              <button disabled={pending} className={btn} onClick={() => start(async () => { const x = await editEntry(r.id, date, tin, tout || null, why); if (x.ok) setEditing(false); else setErr(x.error); })}>Save</button>
            ) : (
              <button disabled={pending} className={btn} onClick={() => start(async () => { const x = await requestFix(r.id, date, tin, tout || null, why); if (x.ok) { setEditing(false); setSent(x.message ?? "Sent."); } else setErr(x.error); })}>Send to a manager</button>
            )}
            <button disabled={pending} className={btn} onClick={() => setEditing(false)}>Cancel</button>
            {manage && <button disabled={pending} className="ml-auto text-sm underline" onClick={() => start(async () => { const x = await deleteEntry(r.id); if (!x.ok) setErr(x.error); })}>Delete entry</button>}
          </div>
        </div>
      )}
    </li>
  );
}

function SettingsForm({ initial, hasAddress }: { initial: ClockSettings; hasAddress: boolean }) {
  const [s, setS] = useState(initial);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <section className="space-y-3 rounded-2xl border border-line bg-surface p-4">
      <h2 className="text-lg font-semibold">Time clock settings</h2>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={s.on} onChange={(e) => setS({ ...s, on: e.target.checked })} /> Use the time clock</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={s.requireOnSite} onChange={(e) => setS({ ...s, requireOnSite: e.target.checked })} /> Only at the salon (away from it, a manager clocks them with a note)</label>
      {!hasAddress && s.requireOnSite && <p className="text-sm font-semibold">Add the salon&apos;s street address and ZIP in Settings → Salon so the clock knows where the salon is.</p>}
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm font-medium">At the salon means within (meters)<input type="number" min={50} max={2000} step={10} className={`${input} mt-1`} value={s.radiusMeters} onChange={(e) => setS({ ...s, radiusMeters: Number(e.target.value) })} /></label>
        <label className="text-sm font-medium">Overtime after (hours a week, 0 = none)<input type="number" min={0} max={80} step={1} className={`${input} mt-1`} value={s.overtimeAfterHours} onChange={(e) => setS({ ...s, overtimeAfterHours: Number(e.target.value) })} /></label>
        <label className="text-sm font-medium">Overtime pay (× hourly)<input type="number" min={1} max={3} step={0.25} className={`${input} mt-1`} value={s.overtimeRate} onChange={(e) => setS({ ...s, overtimeRate: Number(e.target.value) })} /></label>
      </div>
      <p className="text-xs text-muted">Hourly rates are set per person on the Pay page. Weeks run Monday to Sunday. Check your state&apos;s overtime rules; some count daily overtime too.</p>
      {msg && <p role="status" className="staff-filter text-sm font-semibold">{msg}</p>}
      <button disabled={pending} onClick={() => start(async () => { const r = await saveClockSettings(s); setMsg(r.ok ? "Saved." : r.error); })} className="rounded-lg bg-foreground px-4 py-2.5 font-semibold text-background disabled:opacity-60">Save settings</button>
    </section>
  );
}
