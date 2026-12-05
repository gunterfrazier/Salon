"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { EVAL_METRICS, KINDS, kindLabel, metricDef, parseTarget, targetText, type MetricKey, type TemplateInput } from "@/lib/evaluations/catalog";
import { archiveTemplate, saveTemplate } from "../actions";

type T = TemplateInput & { id: string | null };
const field = "mt-1 w-full rounded-xl border border-line bg-background px-3 py-2";
const BLANK: T = { id: null, name: "", kind: "custom", periodDays: 90, compare: { salon: true, goal: true, benchmark: false }, metrics: [], ratings: [{ label: "", help: "" }], merit: false };

export default function TemplatesEditor({ templates }: { templates: T[] }) {
  const [open, setOpen] = useState<T | null>(null);
  if (open) return <Editor key={open.id ?? "new"} t={open} close={() => setOpen(null)} />;
  return (
    <div className="space-y-3">
      <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
        {templates.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
            <span>
              <span className="block font-semibold">{t.name}</span>
              <span className="block text-xs text-muted">{kindLabel(t.kind)} · {t.periodDays} days · {t.metrics.length} numbers · {t.ratings.length} rated items{t.merit ? " · merit increase" : ""}</span>
            </span>
            <span className="flex gap-2">
              <button onClick={() => setOpen({ ...t, id: null, name: `${t.name} (copy)`.slice(0, 80) })} className="rounded-full border border-line px-3 py-1.5 text-sm font-semibold">Copy</button>
              <button onClick={() => setOpen(t)} className="rounded-full bg-foreground px-3 py-1.5 text-sm font-semibold text-background">Edit</button>
            </span>
          </li>
        ))}
      </ul>
      <button onClick={() => setOpen(BLANK)} className="rounded-full border border-line px-4 py-2 text-sm font-semibold">New template</button>
    </div>
  );
}

function Editor({ t, close }: { t: T; close: () => void }) {
  const router = useRouter();
  const [v, setV] = useState<T>(t);
  const [texts, setTexts] = useState<Record<string, string>>(() => Object.fromEntries(t.metrics.flatMap((m) => {
    const u = metricDef(m.key)!.unit;
    return [[`${m.key}:goal`, targetText(u, m.goal)], [`${m.key}:benchmark`, targetText(u, m.benchmark)]];
  })));
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const set = <K extends keyof T>(k: K, val: T[K]) => setV((x) => ({ ...x, [k]: val }));
  const on = (k: MetricKey) => v.metrics.some((m) => m.key === k);
  const toggle = (k: MetricKey) => set("metrics", on(k) ? v.metrics.filter((m) => m.key !== k) : [...v.metrics, { key: k, goal: null, benchmark: null }]);
  const rating = (i: number, patch: Partial<T["ratings"][number]>) => set("ratings", v.ratings.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const move = (i: number, d: number) => {
    const list = [...v.ratings];
    const j = i + d;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    set("ratings", list);
  };

  const save = () => {
    const metrics: TemplateInput["metrics"] = [];
    for (const m of v.metrics) {
      const d = metricDef(m.key)!;
      const goal = parseTarget(d.unit, texts[`${m.key}:goal`]);
      const benchmark = parseTarget(d.unit, texts[`${m.key}:benchmark`]);
      if (goal === "invalid" || benchmark === "invalid") return setError(`Check the goal and benchmark for ${d.label}.`);
      metrics.push({ key: m.key, goal, benchmark });
    }
    setError("");
    start(async () => {
      const r = await saveTemplate(v.id, { ...v, metrics, ratings: v.ratings.filter((x) => x.label.trim()) });
      if (!r.ok) return setError(r.error);
      router.refresh();
      close();
    });
  };

  return (
    <div className="space-y-5">
      <section className="grid gap-3 rounded-2xl border border-line bg-surface p-4 sm:grid-cols-3">
        <label className="text-sm sm:col-span-3">Name<input className={field} value={v.name} maxLength={80} onChange={(e) => set("name", e.target.value)} /></label>
        <label className="text-sm">Type
          <select className={field} value={v.kind} onChange={(e) => set("kind", e.target.value as T["kind"])}>{KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}</select>
        </label>
        <label className="text-sm">Review period (days)<input type="number" min={7} max={730} className={field} value={v.periodDays} onChange={(e) => set("periodDays", Number(e.target.value))} /></label>
        <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" checked={v.merit} onChange={(e) => set("merit", e.target.checked)} />Ask for a merit increase %</label>
        <fieldset className="text-sm sm:col-span-3">
          <legend>Compare their numbers with</legend>
          <div className="mt-2 flex flex-wrap gap-4">
            {(["salon", "goal", "benchmark"] as const).map((k) => (
              <label key={k} className="flex items-center gap-1.5"><input type="checkbox" checked={v.compare[k]} onChange={(e) => set("compare", { ...v.compare, [k]: e.target.checked })} />
                {k === "salon" ? "Salon average" : k === "goal" ? "Goal (salon goal here; personal goal on each evaluation)" : "Benchmark (an industry or outside figure)"}</label>
            ))}
          </div>
        </fieldset>
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold">Numbers</h2>
        <p className="text-xs text-muted">Money in dollars, rates as percents (70 = 70%), time over booked in minutes, survey scores 1–5.</p>
        <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
          {EVAL_METRICS.map((d) => (
            <li key={d.key} className="flex flex-wrap items-center gap-3 p-2.5 text-sm">
              <label className="flex min-w-56 flex-1 items-center gap-2">
                <input type="checkbox" checked={on(d.key)} onChange={() => toggle(d.key)} />
                <span>{d.label}<span className="block text-xs text-muted">{d.help}</span></span>
              </label>
              {on(d.key) && (["goal", "benchmark"] as const).map((f) => (
                <label key={f} className="text-xs text-muted">{f === "goal" ? "Goal" : "Benchmark"}
                  <input inputMode="decimal" value={texts[`${d.key}:${f}`] ?? ""} onChange={(e) => setTexts((x) => ({ ...x, [`${d.key}:${f}`]: e.target.value }))}
                    className="ml-1 w-20 rounded-lg border border-line bg-background px-2 py-1 text-right text-sm text-foreground" />
                </label>
              ))}
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold">Items you rate (1–5)</h2>
        <ul className="space-y-2">
          {v.ratings.map((r, i) => (
            <li key={i} className="flex flex-wrap items-end gap-2 rounded-2xl border border-line bg-surface p-3">
              <label className="min-w-40 flex-1 text-sm">Item<input className={field} value={r.label} maxLength={60} onChange={(e) => rating(i, { label: e.target.value })} /></label>
              <label className="min-w-56 flex-[2] text-sm">What it covers<input className={field} value={r.help} maxLength={160} onChange={(e) => rating(i, { help: e.target.value })} /></label>
              <span className="flex gap-1">
                <button type="button" aria-label="Move up" onClick={() => move(i, -1)} className="rounded-full border border-line px-2.5 py-1.5 text-sm">↑</button>
                <button type="button" aria-label="Move down" onClick={() => move(i, 1)} className="rounded-full border border-line px-2.5 py-1.5 text-sm">↓</button>
                <button type="button" aria-label="Remove" onClick={() => set("ratings", v.ratings.filter((_, j) => j !== i))} className="rounded-full border border-line px-2.5 py-1.5 text-sm">✕</button>
              </span>
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => set("ratings", [...v.ratings, { label: "", help: "" }])} className="rounded-full border border-line px-3 py-1.5 text-sm font-semibold">Add item</button>
      </section>

      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button disabled={busy} onClick={save} className="rounded-full bg-foreground px-5 py-2 text-sm font-semibold text-background disabled:opacity-50">{busy ? "Saving…" : "Save template"}</button>
        <button onClick={close} className="rounded-full border border-line px-5 py-2 text-sm font-semibold">Cancel</button>
        {v.id && (
          <button disabled={busy} onClick={() => start(async () => { const r = await archiveTemplate(v.id!); if (r.ok) { router.refresh(); close(); } else setError(r.error); })}
            className="ml-auto rounded-full px-4 py-2 text-sm font-semibold text-red-700 dark:text-red-300">Remove template</button>
        )}
      </div>
    </div>
  );
}
