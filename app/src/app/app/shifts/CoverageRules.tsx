"use client";

import Link from "next/link";
import { weekOf } from "@/lib/clock/rules";
import { useState, useTransition } from "react";
import { addDays, formatDay } from "@/lib/time/zone";
import type { CoverageBlock, CoverageState, StaffingRules, dayCoverage } from "@/lib/staffing/coverage";
import { saveStaffingRules } from "./actions";

const labels = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const field = "min-h-10 rounded-lg border border-muted bg-background px-2 text-sm";
const button = "min-h-10 rounded-lg border border-line px-3 text-sm hover:bg-background";
const block = (): CoverageBlock => ({ start: "09:00", end: "17:00", stylist: 1, front_desk: 0 });
const styles: Record<CoverageState, string> = {
  Closed: "bg-closed text-muted", Unconfigured: "bg-background text-muted",
  Unstaffed: "bg-red-100 text-red-950 dark:bg-red-950 dark:text-red-100",
  Understaffed: "bg-amber-100 text-amber-950 dark:bg-amber-950 dark:text-amber-100",
  "Fully staffed": "bg-emerald-100 text-emerald-950 dark:bg-emerald-950 dark:text-emerald-100",
};

export default function CoverageRules({ coverage, rules, manage, week, location, month, selected, audit = [] }: {
  coverage: ReturnType<typeof dayCoverage>[]; rules: StaffingRules; manage: boolean; week: string; location: string; month?: string; selected?: string; audit?: { id: number; event: string; recorded_at: string }[];
}) {
  const [draft, setDraft] = useState(rules);
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; message: string }>();
  const selectedDay = coverage.find((day) => day.date === selected);
  return (
    <section aria-labelledby="coverage-title" className="space-y-3 rounded-xl border border-line bg-surface p-4">
      <h2 id="coverage-title" className="font-semibold">Coverage at {location}</h2>
      {month && <p className="font-medium">{formatDay(month, { month: "long", year: "numeric" })}</p>}
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {coverage.map((day) => (
          <li key={day.date} className={`min-w-0 rounded-lg p-2 text-sm ${styles[day.state]}`}>
            {month ? <Link href={`/app/shifts?week=${weekOf(day.date)}&day=${day.date}`} aria-current={day.date === selected ? "date" : undefined} className="block min-h-8 font-semibold underline">{formatDay(day.date, { weekday: "short", day: "numeric" })}</Link> : <details>
              <summary className="cursor-pointer font-semibold">{formatDay(day.date, { weekday: "short", day: "numeric" })}</summary>
              <ul className="mt-2 space-y-2">
                {day.blocks.map((row, index) => (
                  <li key={index} className="break-words text-xs">
                    <p>{row.start}–{row.end}</p>
                    {row.roles.map(({role, assigned, required}) => <p key={role}>{role === "stylist" ? "Stylists" : "Reception"} {assigned}/{required}</p>)}
                  </li>
                ))}
                {!!day.requiredMinutes && <li className="text-xs">{Math.round(day.requiredMinutes / 6) / 10} staff hours needed</li>}
              </ul>
            </details>}
            <p className="mt-1">{day.state}{day.gaps > 0 ? ` · ${day.gaps} open` : ""}</p>
          </li>
        ))}
      </ul>
      {selectedDay && (
        <section aria-label="Selected day blocks" className="rounded-lg border border-line p-3">
          <h3 className="font-semibold">{formatDay(selectedDay.date)}</h3>
          {!selectedDay.blocks.length && <p className="text-sm text-muted">{selectedDay.state}</p>}
          <ul className="space-y-1 text-sm">
            {selectedDay.blocks.map((row, index) => (
              <li key={index}>{row.start}–{row.end} · {row.roles.map(({ role, assigned, required }) => `${role === "stylist" ? "Stylists" : "Reception"} ${assigned}/${required}`).join(" · ")}</li>
            ))}
          </ul>
        </section>
      )}
      {manage && audit.length > 0 && <details className="text-sm"><summary>Recent schedule changes</summary><ul className="mt-2 space-y-1">{audit.map((item) => <li key={item.id}>Shift {item.event} · {item.recorded_at.slice(0, 16).replace("T", " ")} UTC</li>)}</ul></details>}
      {manage && (
        <details className="rounded-lg border border-line p-3">
          <summary className="cursor-pointer font-semibold">Edit coverage rules</summary>
          <form className="mt-3 space-y-4" onSubmit={(event) => {
            event.preventDefault();
            start(async () => {
              const response = await saveStaffingRules(draft);
              setResult({ ok: response.ok, message: response.ok ? response.message ?? "Saved." : response.error });
            });
          }}>
            <label className="flex flex-wrap items-center gap-2 text-sm">
              Daily shifts per employee (0 for no limit)
              <input type="number" min="0" max="20" className={`${field} w-20`} value={draft.dailyShiftLimit ?? 0}
                onChange={(event) => setDraft({ ...draft, dailyShiftLimit: Number(event.target.value) })} />
            </label>
            <div className="space-y-2">
              <h3 className="font-semibold">Recurring blocks</h3>
              {draft.templates.map((item, index) => (
                <fieldset key={index} className="space-y-2 rounded-lg border border-line p-2">
                  <legend className="px-1 text-sm">Block {index + 1}</legend>
                  <div className="flex flex-wrap gap-2">
                    {labels.map((day, number) => <label key={day} className="inline-flex min-h-9 items-center gap-1 text-sm">
                      <input type="checkbox" checked={item.weekdays.includes(number)} onChange={(event) => setDraft({
                        ...draft, templates: draft.templates.map((row, i) => i === index ? { ...row, weekdays: event.target.checked ? [...row.weekdays, number] : row.weekdays.filter((value) => value !== number) } : row),
                      })} />{day}
                    </label>)}
                  </div>
                  <BlockFields value={item} onChange={(next) => setDraft({ ...draft, templates: draft.templates.map((row, i) => i === index ? { ...row, ...next } : row) })} />
                  <button type="button" className={button} onClick={() => setDraft({ ...draft, templates: draft.templates.filter((_, i) => i !== index) })}>Remove block</button>
                </fieldset>
              ))}
              <button type="button" className={button} onClick={() => setDraft({ ...draft, templates: [...draft.templates, { ...block(), weekdays: [1, 2, 3, 4, 5] }] })}>Add recurring block</button>
            </div>
            <div className="space-y-2">
              <h3 className="font-semibold">Date overrides</h3>
              <p className="text-sm text-muted">An open override replaces that day’s blocks, even on a holiday. Use Closed to plan zero coverage.</p>
              {draft.overrides.map((item, index) => {
                const update = (next: typeof item) => setDraft({ ...draft, overrides: draft.overrides.map((row, i) => i === index ? next : row) });
                return (
                  <fieldset key={index} className="space-y-2 rounded-lg border border-line p-2">
                    <legend className="px-1 text-sm">Override {index + 1}</legend>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="flex flex-wrap items-center gap-2 text-sm">Date <input className={field} type="date" required value={item.date} onChange={(event) => update({ ...item, date: event.target.value })} /></label>
                      <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" checked={item.closed} onChange={(event) => update({ ...item, closed: event.target.checked })} /> Closed</label>
                      <button type="button" className={button} onClick={() => setDraft({ ...draft, overrides: draft.overrides.filter((_, i) => i !== index) })}>Remove override</button>
                    </div>
                    {!item.closed && <>
                      {item.blocks.map((row, i) => <div key={i} className="flex flex-wrap items-end gap-2">
                        <BlockFields value={row} onChange={(next) => update({ ...item, blocks: item.blocks.map((current, j) => j === i ? next : current) })} />
                        <button type="button" className={button} onClick={() => update({ ...item, blocks: item.blocks.filter((_, j) => j !== i) })}>Remove block</button>
                      </div>)}
                      <button type="button" className={button} onClick={() => update({ ...item, blocks: [...item.blocks, block()] })}>Add date block</button>
                    </>}
                  </fieldset>
                );
              })}
              <button type="button" className={button} onClick={() => {
                const date = Array.from({ length: 7 }, (_, i) => addDays(week, i)).find((day) => !draft.overrides.some((item) => item.date === day)) ?? "";
                setDraft({ ...draft, overrides: [...draft.overrides, { date, closed: false, blocks: [block()] }] });
              }}>Add date override</button>
            </div>
            <button disabled={pending} className="rounded-lg bg-accent px-4 py-2 font-semibold text-on-accent disabled:opacity-50">{pending ? "Saving…" : "Save coverage rules"}</button>
            {result && <p role={result.ok ? "status" : "alert"} className="text-sm">{result.message}</p>}
          </form>
        </details>
      )}
    </section>
  );
}

function BlockFields({ value, onChange }: { value: CoverageBlock; onChange: (block: CoverageBlock) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      <label className="grid gap-1 text-sm">Start<input type="time" required className={field} value={value.start} onChange={(event) => onChange({ ...value, start: event.target.value })} /></label>
      <label className="grid gap-1 text-sm">End<input type="time" required className={field} value={value.end} onChange={(event) => onChange({ ...value, end: event.target.value })} /></label>
      <label className="grid gap-1 text-sm">Stylists<input type="number" min="0" max="30" required className={`${field} w-20`} value={value.stylist} onChange={(event) => onChange({ ...value, stylist: Number(event.target.value) })} /></label>
      <label className="grid gap-1 text-sm">Reception<input type="number" min="0" max="30" required className={`${field} w-20`} value={value.front_desk} onChange={(event) => onChange({ ...value, front_desk: Number(event.target.value) })} /></label>
    </div>
  );
}
