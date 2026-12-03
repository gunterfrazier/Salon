"use client";

import When from "@/components/When";
import Link from "next/link";
import { useState, useTransition } from "react";
import { money } from "@/lib/format";
import type { CloseSummary } from "@/lib/reports/close";
import { needsNote, parseCents, variance } from "@/lib/reports/close";
import { closeDay } from "./actions";

const METHOD: Record<string, string> = { cash: "Cash", card: "Card", zelle: "Zelle", venmo_direct: "Venmo", venmo: "Venmo", cash_app_direct: "Cash App", cash_app_pay: "Cash App Pay", paypal_me: "PayPal", paypal: "PayPal", apple_cash: "Apple Cash", apple_pay: "Apple Pay", google_pay: "Google Pay", other: "Other" };
const input = "w-full rounded-lg border border-line bg-background px-3 py-2.5 text-base";
const signed = (c: number) => (c === 0 ? "$0.00" : `${c > 0 ? "+" : "−"}${money(Math.abs(c))}`);

export default function CloseView({ day, today, prev, next, summary, closed, recent, tz }: {
  /** Salon zone: `day` is a salon day; the close time shows in this device's zone. */
  tz: string;
  day: string; today: string; prev: string; next: string | null; summary: CloseSummary;
  closed: { opening: number; cashNet: number; counted: number; variance: number; note: string | null; by: string; at: string } | null;
  recent: { day: string; variance: number }[];
}) {
  const [pending, start] = useTransition();
  const [f, setF] = useState({ opening: "", counted: "", note: "" });
  const [msg, setMsg] = useState<string | null>(null);
  const opening = f.opening.trim() ? parseCents(f.opening) : 0;
  const counted = parseCents(f.counted);
  const live = opening !== null && counted !== null ? variance(counted, opening, summary.cashNet) : null;

  return (
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-4">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="font-display text-3xl">Daily close</h1>
          <p className="text-sm text-muted">{new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })}{day === today ? " (today)" : ""}</p>
        </div>
        <nav aria-label="Day" className="flex gap-2 text-sm">
          <Link href={`/app/reports/close?day=${prev}`} className="rounded-lg border border-line px-3 py-1.5">← Previous day</Link>
          {next && <Link href={`/app/reports/close?day=${next}`} className="rounded-lg border border-line px-3 py-1.5">Next day →</Link>}
        </nav>
      </header>

      <section aria-labelledby="tenders-h" className="rounded-2xl border border-line bg-surface p-4">
        <h2 id="tenders-h" className="font-semibold">Taken in by payment method</h2>
        {summary.tenders.length === 0 ? <p className="mt-2 text-sm text-muted">No payments recorded this day.</p> : (
          <table className="mt-2 w-full text-sm">
            <tbody className="divide-y divide-line">
              {summary.tenders.map((t) => <tr key={t.method}><th scope="row" className="py-2 text-left font-normal">{METHOD[t.method] ?? t.method} <span className="text-muted">· {t.count}</span></th><td className="py-2 text-right font-mono">{money(t.cents)}</td></tr>)}
              <tr><th scope="row" className="py-2 text-left">Total</th><td className="py-2 text-right font-mono font-semibold">{money(summary.total)}</td></tr>
            </tbody>
          </table>
        )}
        <p className="mt-2 text-xs text-muted">Includes deposits, services, retail, tips and fees; refunds count against their method. Gift card redemptions aren&apos;t money taken in, so they&apos;re left out.</p>
      </section>

      <section aria-labelledby="drawer-h" className="space-y-3 rounded-2xl border border-line bg-surface p-4">
        <h2 id="drawer-h" className="font-semibold">Cash drawer</h2>
        {closed ? (
          <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            <div><dt className="text-muted">Starting cash</dt><dd className="font-mono">{money(closed.opening)}</dd></div>
            <div><dt className="text-muted">Cash taken in</dt><dd className="font-mono">{money(closed.cashNet)}</dd></div>
            <div><dt className="text-muted">Counted</dt><dd className="font-mono">{money(closed.counted)}</dd></div>
            <div><dt className="text-muted">Difference</dt><dd className="font-mono font-semibold">{signed(closed.variance)}</dd></div>
            <p className="col-span-full text-muted">Closed by {closed.by}, <When at={closed.at} tz={tz} as="datetime" year={false} />.{closed.note ? ` “${closed.note}”` : ""}</p>
          </dl>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await closeDay({ day, ...f }); setMsg(r.ok ? r.message : r.error); }); }} className="space-y-3">
            <p className="text-sm">Cash taken in: <span className="font-mono font-semibold">{money(summary.cashNet)}</span></p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1 text-sm"><span className="font-semibold">Starting cash (float)</span><input value={f.opening} onChange={(e) => setF({ ...f, opening: e.target.value })} inputMode="decimal" placeholder="0.00" className={input} /></label>
              <label className="block space-y-1 text-sm"><span className="font-semibold">Cash counted now</span><input required value={f.counted} onChange={(e) => setF({ ...f, counted: e.target.value })} inputMode="decimal" placeholder="0.00" className={input} /></label>
            </div>
            {live !== null && <p role="status" className="text-sm font-semibold">{live === 0 ? "The drawer matches." : `${live > 0 ? "Over" : "Short"} by ${money(Math.abs(live))}.`}</p>}
            <label className="block space-y-1 text-sm"><span className="font-semibold">Note{live !== null && needsNote(live) ? " (needed)" : " (optional)"}</span><input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} maxLength={500} placeholder="e.g. Gave $5 change from tips" className={input} /></label>
            <button disabled={pending} className="rounded-lg bg-foreground px-4 py-2.5 font-semibold text-background disabled:opacity-60">{pending ? "Closing…" : "Close the day"}</button>
            <p className="text-xs text-muted">A closed day can&apos;t be changed. Note any later correction on the next day&apos;s close.</p>
          </form>
        )}
        {msg && <p role="status" className="text-sm font-semibold">{msg}</p>}
      </section>

      {recent.length > 0 && (
        <section aria-labelledby="recent-h" className="space-y-2">
          <h2 id="recent-h" className="font-semibold">Recent closes</h2>
          <ul className="divide-y divide-line rounded-2xl border border-line bg-surface text-sm">
            {recent.map((r) => <li key={r.day}><Link href={`/app/reports/close?day=${r.day}`} className="flex justify-between px-4 py-2"><span>{r.day}</span><span className="font-mono">{signed(r.variance)}</span></Link></li>)}
          </ul>
        </section>
      )}
    </main>
  );
}
