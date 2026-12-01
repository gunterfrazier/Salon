"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { money } from "@/lib/format";
import { GROUPS, MEASURES, type BuilderConfig } from "@/lib/reports/builder";
import { toCsv } from "@/lib/reports/build";
import { deleteReport, saveReport } from "./actions";

const RANGES = { week: "This week", month: "This month", last_month: "Last month", quarter: "This quarter", year: "This year", last_year: "Last year" } as const;
const select = "rounded-lg border border-line bg-background px-3 py-2";

export default function BuilderView({ config, range, from, to, visits, rows, saved }: {
  config: BuilderConfig; range: string; from: string; to: string; visits: number;
  rows: { label: string; value: number }[];
  saved: { id: string; name: string; shared: boolean; mine: boolean; config: BuilderConfig; range: string }[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [name, setName] = useState("");
  const [shared, setShared] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const go = (c: BuilderConfig, rg: string) => router.push(`/app/reports/builder?measure=${c.measure}&group=${c.group}&range=${rg}`);
  const fmt = (v: number) => (config.measure === "visits" ? v.toLocaleString() : money(v));
  const max = Math.max(1, ...rows.map((r) => r.value));
  const total = config.measure === "avg" ? null : rows.reduce((n, r) => n + r.value, 0);
  const csv = () => {
    const blob = new Blob([toCsv([[GROUPS[config.group], MEASURES[config.measure]], ...rows.map((r) => [r.label, config.measure === "visits" ? r.value : (r.value / 100).toFixed(2)])])], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${MEASURES[config.measure]} by ${GROUPS[config.group]} ${from} to ${to}.csv`.replace(/\s+/g, "-").toLowerCase();
    a.click();
  };

  return (
    <main className="mx-auto max-w-5xl space-y-4 px-4 py-4">
      <header className="space-y-1">
        <h1 className="font-display text-3xl">Build a report</h1>
        <p className="text-sm text-muted">From completed visits, using the same numbers as the Overview. {from} to {to}: {visits} visit{visits === 1 ? "" : "s"}.</p>
      </header>
      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-line bg-surface p-4">
        <label className="text-sm"><span className="block font-semibold">Show</span>
          <select value={config.measure} onChange={(e) => go({ ...config, measure: e.target.value as BuilderConfig["measure"] }, range)} className={select}>{Object.entries(MEASURES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </label>
        <label className="text-sm"><span className="block font-semibold">By</span>
          <select value={config.group} onChange={(e) => go({ ...config, group: e.target.value as BuilderConfig["group"] }, range)} className={select}>{Object.entries(GROUPS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </label>
        <label className="text-sm"><span className="block font-semibold">Period</span>
          <select value={range in RANGES ? range : "month"} onChange={(e) => go(config, e.target.value)} className={select}>{Object.entries(RANGES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </label>
        <button type="button" onClick={csv} disabled={!rows.length} className="rounded-lg border border-line px-3 py-2 text-sm font-semibold disabled:opacity-60">Download CSV</button>
      </div>

      {rows.length === 0 ? <p className="rounded-xl border border-line bg-surface p-4 text-sm text-muted">No completed visits in this period.</p> : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
          <table className="w-full min-w-[28rem] text-sm">
            <caption className="sr-only">{MEASURES[config.measure]} by {GROUPS[config.group]}</caption>
            <thead><tr className="text-left text-muted"><th className="p-3">{GROUPS[config.group]}</th><th className="p-3 text-right">{MEASURES[config.measure]}</th><th className="w-1/3 p-3"><span className="sr-only">Bar</span></th></tr></thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r.label}>
                  <th scope="row" className="p-3 text-left font-normal">{r.label}</th>
                  <td className="p-3 text-right font-mono tabular-nums">{fmt(r.value)}</td>
                  <td className="p-3"><span aria-hidden className="block h-2 rounded-full bg-accent" style={{ width: `${(r.value / max) * 100}%` }} /></td>
                </tr>
              ))}
              {total !== null && <tr><th scope="row" className="p-3 text-left">Total{config.group === "category" || config.group === "service" ? (config.measure === "visits" ? " (a visit counts once per group)" : "") : ""}</th><td className="p-3 text-right font-mono font-semibold">{fmt(total)}</td><td /></tr>}
            </tbody>
          </table>
        </div>
      )}

      <section aria-labelledby="save-h" className="space-y-2 rounded-2xl border border-line bg-surface p-4">
        <h2 id="save-h" className="font-semibold">Save this view</h2>
        <form onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await saveReport(name, config, range, shared); setMsg(r.ok ? "Saved." : r.error); if (r.ok) setName(""); }); }} className="flex flex-wrap items-center gap-2">
          <label className="flex-1"><span className="sr-only">Report name</span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="e.g. Color sales by month" className="w-full rounded-lg border border-line bg-background px-3 py-2" /></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} className="size-4" /> Share with everyone who sees reports</label>
          <button disabled={pending} className="rounded-lg bg-foreground px-4 py-2 text-sm font-semibold text-background disabled:opacity-60">Save</button>
        </form>
        {saved.length > 0 && (
          <ul className="divide-y divide-line text-sm">
            {saved.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <Link href={`/app/reports/builder?measure=${s.config.measure}&group=${s.config.group}&range=${s.range}`} className="font-semibold underline">{s.name}</Link>
                <span className="flex items-center gap-3 text-muted">{s.shared ? "Shared" : "Only you"}{s.mine && <button disabled={pending} onClick={() => start(async () => { const r = await deleteReport(s.id); setMsg(r.ok ? "Deleted." : r.error); })} className="underline">Delete</button>}</span>
              </li>
            ))}
          </ul>
        )}
        {msg && <p role="status" className="text-sm font-semibold">{msg}</p>}
      </section>
    </main>
  );
}
