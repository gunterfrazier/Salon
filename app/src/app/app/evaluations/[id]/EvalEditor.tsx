"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { metricDef, overall, parseTarget, readyToSign, SCALE, scaleLabel, type EvaluationInput, type RatingEntry, type TemplateInput } from "@/lib/evaluations/catalog";
import type { MetricValues } from "@/lib/evaluations/values";
import { deleteEvaluation, saveEvaluation, signAsManager } from "../actions";
import Numbers from "./Numbers";

const field = "mt-1 w-full rounded-xl border border-line bg-background px-3 py-2";

/** The manager's draft: personal goals, ratings with notes, write-ups, merit, then sign. */
export default function EvalEditor({ id, merit, initial, mine, salon, children }: { id: string; merit: boolean; initial: EvaluationInput & { meritPct: string }; mine: MetricValues; salon: MetricValues; children?: React.ReactNode }) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const targets = useRef(new Map<string, string>());
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const set = <K extends keyof EvaluationInput>(k: K, val: EvaluationInput[K]) => setV((x) => ({ ...x, [k]: val }));
  const rate = (i: number, patch: Partial<RatingEntry>) => set("ratings", v.ratings.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  /** The form with goals and benchmarks typed into the numbers table. */
  const payload = (): EvaluationInput | string => {
    const metrics: TemplateInput["metrics"] = [];
    for (const m of v.metrics) {
      const d = metricDef(m.key)!;
      const next = { ...m };
      for (const f of ["goal", "benchmark"] as const) {
        const typed = targets.current.get(`${m.key}:${f}`);
        if (typed === undefined) continue;
        const t = parseTarget(d.unit, typed);
        if (t === "invalid") return `Check the ${f} for ${d.label}.`;
        next[f] = t;
      }
      metrics.push(next);
    }
    return { ...v, metrics };
  };
  const run = (fn: (p: EvaluationInput) => Promise<{ ok: boolean; error?: string }>, okText: string) => {
    const p = payload();
    if (typeof p === "string") return setMsg({ ok: false, text: p });
    setMsg(null);
    start(async () => {
      const r = await fn(p);
      setMsg(r.ok ? { ok: true, text: okText } : { ok: false, text: r.error ?? "Something went wrong." });
      if (r.ok) router.refresh();
    });
  };
  const score = overall(v.ratings);

  return (
    <div className="space-y-5">
      <section className="grid gap-3 rounded-2xl border border-line bg-surface p-4 sm:grid-cols-3">
        <label className="text-sm sm:col-span-3">Title<input className={field} value={v.title} onChange={(e) => set("title", e.target.value)} maxLength={120} /></label>
        <label className="text-sm">From<input type="date" className={field} value={v.periodFrom} onChange={(e) => set("periodFrom", e.target.value)} /></label>
        <label className="text-sm">To<input type="date" className={field} value={v.periodTo} onChange={(e) => set("periodTo", e.target.value)} /></label>
        <fieldset className="text-sm">
          <legend>Compare with</legend>
          <div className="mt-2 flex flex-wrap gap-3">
            {(["salon", "goal", "benchmark"] as const).map((k) => (
              <label key={k} className="flex items-center gap-1.5"><input type="checkbox" checked={v.compare[k]} onChange={(e) => set("compare", { ...v.compare, [k]: e.target.checked })} />{k === "salon" ? "Salon average" : k === "goal" ? "Goal" : "Benchmark"}</label>
            ))}
          </div>
        </fieldset>
        <p className="text-xs text-muted sm:col-span-3">Changed the dates? Save to update the numbers.</p>
      </section>

      <Numbers metrics={v.metrics} compare={v.compare} mine={mine} salon={salon} onGoal={(key, f, text) => targets.current.set(`${key}:${f}`, text)} />
      {v.metrics.length > 0 && <p className="-mt-3 text-xs text-muted">Goals start from the template; change them here to set personal goals for {initial.title.split(": ").pop()}.</p>}
      {children}

      {v.ratings.length > 0 && (
        <section className="space-y-2">
          <div className="flex items-baseline justify-between">
            <h2 className="font-semibold">Your ratings</h2>
            <p className="text-sm text-muted">{score === null ? "Not rated yet" : <><strong className="text-foreground">{score}</strong> of 5 overall</>}</p>
          </div>
          <ul className="space-y-3">
            {v.ratings.map((r, i) => (
              <li key={r.label} className="rounded-2xl border border-line bg-surface p-3">
                <p className="font-semibold">{r.label}</p>
                {r.help && <p className="text-xs text-muted">{r.help}</p>}
                <div role="radiogroup" aria-label={r.label} className="mt-2 flex flex-wrap gap-1.5">
                  {SCALE.map((s) => (
                    <button key={s.score} type="button" role="radio" aria-checked={r.score === s.score} title={s.label} onClick={() => rate(i, { score: s.score })}
                      className={`min-w-11 rounded-full px-3 py-1.5 text-sm font-semibold ${r.score === s.score ? "bg-foreground text-background" : "border border-line"}`}>{s.score}</button>
                  ))}
                  <span className="self-center text-xs text-muted">{scaleLabel(r.score)}</span>
                </div>
                <textarea aria-label={`${r.label} note`} placeholder="Note (optional): an example or what would move it up" rows={2} value={r.note} onChange={(e) => rate(i, { note: e.target.value })} className={`${field} text-sm`} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm">Strengths<textarea rows={4} className={field} value={v.strengths} onChange={(e) => set("strengths", e.target.value)} /></label>
        <label className="text-sm">To work on<textarea rows={4} className={field} value={v.improvements} onChange={(e) => set("improvements", e.target.value)} /></label>
        <label className="text-sm">Goals for next period<textarea rows={4} className={field} value={v.nextGoals} onChange={(e) => set("nextGoals", e.target.value)} /></label>
      </section>

      {merit && (
        <label className="block max-w-xs text-sm">Merit increase recommended (%)
          <input inputMode="decimal" className={field} placeholder="e.g. 3" value={String(v.meritPct ?? "")} onChange={(e) => set("meritPct", e.target.value.replace(/[^\d.]/g, ""))} />
        </label>
      )}

      {msg && <p role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}>{msg.text}</p>}
      <div className="flex flex-wrap gap-2">
        <button disabled={busy} onClick={() => run((p) => saveEvaluation(id, p), "Saved.")} className="rounded-full border border-line px-5 py-2 text-sm font-semibold">Save draft</button>
        <button disabled={busy} onClick={() => {
          const missing = readyToSign(v.ratings);
          if (missing) return setMsg({ ok: false, text: missing });
          run((p) => signAsManager(id, p), "Signed and shared.");
        }} className="rounded-full bg-foreground px-5 py-2 text-sm font-semibold text-background disabled:opacity-50">Sign and share</button>
        <button disabled={busy} onClick={() => {
          if (!confirm("Delete this draft?")) return;
          start(async () => { const r = await deleteEvaluation(id); if (r.ok) router.push("/app/evaluations"); else setMsg({ ok: false, text: r.error }); });
        }} className="ml-auto rounded-full px-4 py-2 text-sm font-semibold text-red-700 dark:text-red-300">Delete draft</button>
      </div>
      <p className="text-xs text-muted">Signing keeps the numbers as they are today and lets the team member read and sign it. You can reopen it until they sign.</p>
    </div>
  );
}
