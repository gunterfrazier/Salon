"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { addDays, formatDay } from "@/lib/time/zone";
import { addShift, copyWeek, deleteShift, moveShift, publishStaffingWeek, approvePlanningEntry } from "./actions";

interface Shift {
  id: string;
  staffId: string;
  date: string;
  start: string;
  end: string;
  minutes: number;
  note: string | null;
  published: boolean;
  revision: number;
  conflict?: boolean;
}

const input = "w-full rounded-lg border border-line bg-background px-2 py-1.5 text-base";
const btn = "rounded-lg border border-line px-3 py-1.5 text-sm hover:bg-background disabled:opacity-50";
const hm = (m: number) => `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}`;
const t12 = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return `${((h + 11) % 12) + 1}${m ? `:${String(m).padStart(2, "0")}` : ""}${h < 12 ? "a" : "p"}`;
};

export default function ShiftsView({ manage, me, week, thisWeek, people, shifts, coverage, timeOff, hours = {}, approvals = [] }: {
  coverage?: React.ReactNode; timeOff?: React.ReactNode;
  hours?: Record<string, { scheduled: number; actual: number; projected: number }>;
  approvals?: { id: string; clockOut: string; name: string; minutes: number }[]; manage: boolean; me: string; week: string; thisWeek: string; people: { id: string; name: string }[]; shifts: Shift[] }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [moving, setMoving] = useState<Shift | null>(null);
  const drafts = shifts.filter((shift) => !shift.published);
  const [adding, setAdding] = useState<{ staffId: string; date: string } | null>(null);
  const [form, setForm] = useState({ start: "09:00", end: "17:00", note: "" });
  const list = manage ? people : people.filter((p) => p.id === me).concat(people.filter((p) => p.id !== me));

  function place(shift: Shift, staffId: string, date: string) {
    if (shift.staffId === staffId && shift.date === date) {
      setMoving(null);
      return;
    }
    start(async () => {
      const result = await moveShift(shift.id, shift.revision, staffId, date);
      setMsg(result.ok ? result.message ?? "Moved." : result.error);
      if (result.ok) setMoving(null);
    });
  }

  return (
    <main className="mx-auto max-w-5xl space-y-4 px-4 py-4">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="font-display text-3xl">Staff schedule</h1>
          <p className="text-sm text-muted">Week of {formatDay(week, { month: "long", day: "numeric" })}. {manage ? "Tap + to add a shift." : "Your shifts are first."}</p>
        </div>
        <nav className="flex flex-wrap gap-2" aria-label="Week">
          <Link href={`/app/shifts?week=${addDays(week, -7)}`} className={btn}>‹ Earlier</Link>
          {week !== thisWeek && <Link href="/app/shifts" className={btn}>This week</Link>}
          <Link href={`/app/shifts?week=${addDays(week, 7)}`} className={btn}>Later ›</Link>
          {manage && drafts.length > 0 && <button disabled={pending} className="rounded-lg bg-accent px-3 py-2 text-sm text-on-accent" onClick={() => start(async () => {
            const result = await publishStaffingWeek(drafts.map(({ id, revision }) => ({ id, revision })));
            setMsg(result.ok ? result.message ?? "Published." : result.error);
          })}>Publish {drafts.length} draft shifts</button>}
          {manage && <button disabled={pending} className={btn} onClick={() => start(async () => { const r = await copyWeek(week); setMsg(r.ok ? (r.message ?? "Copied.") : r.error); })}>Copy to next week</button>}
        </nav>
      </header>
      {msg && <p role="status" className="text-sm font-semibold">{msg}</p>}

      {coverage}
      {timeOff}
      {manage && approvals.length > 0 && <details className="rounded-xl border border-line bg-surface p-3">
        <summary className="cursor-pointer font-semibold">Approve finished time entries for planning</summary>
        <ul className="mt-2 space-y-2">{approvals.map((entry) => <li key={entry.id} className="flex flex-wrap items-center gap-2 text-sm">
          {entry.name} · {hm(entry.minutes)}
          <button type="button" disabled={pending} className={btn} onClick={() => start(async () => {
            const result = await approvePlanningEntry(entry.id, entry.clockOut);
            setMsg(result.ok ? result.message ?? "Approved." : result.error);
          })}>Approve hours</button>
        </li>)}</ul>
      </details>}
      {moving && <p role="status" className="text-sm">Choose a destination for {moving.start}–{moving.end}. <button type="button" onClick={() => setMoving(null)} className="underline">Cancel move</button></p>}
      <div className="space-y-3">
        {list.map((p) => {
          const mine = shifts.filter((s) => s.staffId === p.id);
          const total = mine.reduce((n, s) => n + s.minutes, 0);
          return (
            <section key={p.id} className="rounded-xl border border-line bg-surface p-3">
              <h2 className="flex justify-between font-semibold"><span>{p.name}{p.id === me ? " (you)" : ""}</span><span className="text-sm font-normal text-muted">{total ? hm(total) : "No shifts"}</span></h2>
              {hours[p.id] && <p className="mt-1 text-xs text-muted">Scheduled {hm(hours[p.id].scheduled)} · Approved actual {hm(hours[p.id].actual)} · Projected {hm(hours[p.id].projected)}</p>}
              <ol className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-7">
                {days.map((d) => {
                  const here = mine.filter((s) => s.date === d);
                  return (
                    <li key={d} className="min-h-14 rounded-lg border border-line p-2 text-sm" onDragOver={manage ? (event) => event.preventDefault() : undefined}
                      onDrop={manage ? (event) => {
                        event.preventDefault();
                        const shift = shifts.find((item) => item.id === event.dataTransfer.getData("text/plain"));
                        if (shift) place(shift, p.id, d);
                      } : undefined}>
                      <p className="text-xs text-muted">{formatDay(d, { weekday: "short", day: "numeric" })}</p>
                      {here.map((s) => (
                        <p key={s.id} className="font-semibold" draggable={manage && !pending} onDragStart={(event) => event.dataTransfer.setData("text/plain", s.id)}>
                          {t12(s.start)}–{t12(s.end)}{s.conflict && <span className="block text-xs text-red-700 dark:text-red-300">Approved time off · review shift</span>}{!s.published && <span className="block text-xs text-muted">Draft</span>}
                          {s.note && <span className="block text-xs font-normal text-muted">{s.note}</span>}
                          {manage && <button disabled={pending} onClick={() => start(async () => { const r = await deleteShift(s.id, s.revision); if (!r.ok) setMsg(r.error); })} className="text-xs font-normal underline">Remove</button>}
                          {manage && <button type="button" disabled={pending} onClick={() => setMoving(s)} className="ml-1 text-xs font-normal underline">Move</button>}
                        </p>
                      ))}
                      {manage && moving && <button type="button" disabled={pending} className="min-h-10 text-xs underline" onClick={() => place(moving, p.id, d)} aria-label={`Move shift to ${p.name} on ${formatDay(d)}`}>Move here</button>}
                      {manage && !moving && <button onClick={() => setAdding({ staffId: p.id, date: d })} aria-label={`Add a shift for ${p.name} on ${formatDay(d, { weekday: "long" })}`} className="text-xs underline">+</button>}
                    </li>
                  );
                })}
              </ol>
              {adding?.staffId === p.id && (
                <form className="mt-2 grid gap-2 sm:grid-cols-[auto_1fr_1fr_2fr_auto_auto] sm:items-center" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await addShift(p.id, adding.date, form.start, form.end, form.note); if (r.ok) setAdding(null); else setMsg(r.error); }); }}>
                  <span className="text-sm font-semibold">{formatDay(adding.date, { weekday: "short", month: "short", day: "numeric" })}</span>
                  <input type="time" value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} className={input} aria-label="Start" />
                  <input type="time" value={form.end} onChange={(e) => setForm({ ...form, end: e.target.value })} className={input} aria-label="End" />
                  <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Note (optional), e.g. front desk" className={input} aria-label="Note" />
                  <button disabled={pending} className={btn}>Add</button>
                  <button type="button" onClick={() => setAdding(null)} className="text-sm underline">Cancel</button>
                </form>
              )}
            </section>
          );
        })}
        {list.length === 0 && <p className="text-sm text-muted">No employees yet. Booth renters set their own days and aren&apos;t on this schedule.</p>}
      </div>
    </main>
  );
}
