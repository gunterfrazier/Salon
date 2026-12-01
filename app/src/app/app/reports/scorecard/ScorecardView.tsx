"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { money } from "@/lib/format";
import type { KpiUnit, KpiValue, TargetStatus } from "@/lib/reports/kpis";
import { saveTarget } from "./actions";

type Row = { key: string; label: string; unit: KpiUnit; numerator: string; denominator: string | null; better: "higher" | "lower"; value: KpiValue; target: number | null; status: TargetStatus };

const RANGES = [["week", "This week"], ["month", "This month"], ["last_month", "Last month"], ["quarter", "This quarter"], ["year", "This year"]] as const;
const STATUS: Record<TargetStatus, string> = { on_goal: "On goal", below_goal: "Below goal", no_target: "No target", no_data: "Not enough data" };

const show = (unit: KpiUnit, v: number) => (unit === "money" ? money(Math.round(v)) : unit === "percent" ? `${Math.round(v * 1000) / 10}%` : Math.round(v).toLocaleString());
const asInput = (unit: KpiUnit, v: number | null) => (v === null ? "" : unit === "percent" ? String(Math.round(v * 1000) / 10) : unit === "money" ? (v / 100).toFixed(2) : String(v));

export default function ScorecardView({ range, from, to, rows, canEdit }: { range: string; from: string; to: string; rows: Row[]; canEdit: boolean }) {
  const [pending, start] = useTransition();
  const [edit, setEdit] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <main className="mx-auto max-w-5xl space-y-4 px-4 py-4">
      <header className="space-y-2">
        <h1 className="font-display text-3xl">Scorecard</h1>
        <p className="text-sm text-muted">{from} to {to}. Every number uses the same definitions as the Overview. Rates hide until there&apos;s enough to tell.</p>
        <nav aria-label="Period" className="flex flex-wrap gap-2">
          {RANGES.map(([k, l]) => <Link key={k} href={`/app/reports/scorecard?range=${k}`} aria-current={range === k ? "page" : undefined} className={`rounded-lg px-3 py-1.5 text-sm ${range === k ? "bg-surface font-semibold ring-1 ring-foreground" : "border border-line"}`}>{l}</Link>)}
        </nav>
      </header>
      <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
        <table className="w-full min-w-[42rem] text-sm">
          <thead><tr className="text-left text-muted"><th className="p-3">Metric</th><th className="p-3">Actual</th><th className="p-3">Target</th><th className="p-3">Status</th><th className="p-3">Counted</th></tr></thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.key}>
                <th scope="row" className="p-3 text-left font-semibold">{r.label}<span className="block text-xs font-normal text-muted">{r.better === "lower" ? "Lower is better" : "Higher is better"}</span></th>
                <td className="p-3 tabular-nums">{r.value.kind === "value" ? show(r.unit, r.value.value) : "—"}</td>
                <td className="p-3">
                  {canEdit ? (
                    <form onSubmit={(e) => { e.preventDefault(); start(async () => { const x = await saveTarget(r.key, edit[r.key] ?? asInput(r.unit, r.target)); setMsg(x.ok ? `${r.label} target saved.` : x.error); }); }} className="flex items-center gap-1">
                      <label className="sr-only" htmlFor={`t-${r.key}`}>Target for {r.label}</label>
                      {r.unit === "money" && <span aria-hidden>$</span>}
                      <input id={`t-${r.key}`} value={edit[r.key] ?? asInput(r.unit, r.target)} onChange={(e) => setEdit({ ...edit, [r.key]: e.target.value })} inputMode="decimal" className="w-24 rounded-lg border border-line bg-background px-2 py-1.5" />
                      {r.unit === "percent" && <span aria-hidden>%</span>}
                      <button disabled={pending} className="rounded-lg border border-line px-2 py-1.5 text-xs font-semibold">Save</button>
                    </form>
                  ) : r.target !== null ? show(r.unit, r.target) : "—"}
                </td>
                <td className={`p-3 font-semibold ${r.status === "below_goal" ? "text-[var(--color-danger,inherit)]" : ""}`}>{STATUS[r.status]}</td>
                <td className="p-3 text-muted">
                  {r.value.kind === "value" && r.value.denominator !== null ? `${r.value.numerator.toLocaleString()} of ${r.value.denominator.toLocaleString()}` : r.value.kind === "too_few" ? `${r.value.numerator} of ${r.value.denominator} (too few)` : ""}
                  <span className="block text-xs">{r.numerator}{r.denominator ? ` ÷ ${r.denominator}` : ""}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {msg && <p role="status" className="text-sm font-semibold">{msg}</p>}
    </main>
  );
}
