import Link from "next/link";
import { StaffShell } from "@/components/StaffShell";
import { requirePermission } from "@/lib/context";
import { clientInfo, visitRows } from "@/lib/data/insights";
import { buildInsights } from "@/lib/reports/insights";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIn } from "@/lib/time/zone";
import { parseRange } from "../range";
import ReportsNav from "../ReportsNav";

export const metadata = { title: "Client insights" };
export const dynamic = "force-dynamic";

const RANGES = [["month", "This month"], ["last_month", "Last month"], ["quarter", "This quarter"], ["year", "This year"]] as const;
const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : "—");

/** Who's active, how new clients come back, and who to follow up with (consent shown for each). */
export default async function ClientInsightsPage({ searchParams }: { searchParams: Promise<{ range?: string; from?: string; to?: string }> }) {
  const ctx = await requirePermission(["reports.view"]);
  const tz = ctx.business.timezone;
  const today = todayIn(tz);
  const r = parseRange(await searchParams, today);
  const db = createAdminClient();
  const visits = await visitRows(db, ctx.business);
  const info = await clientInfo(db, ctx.business, [...new Set(visits.map((v) => v.clientId))]);
  const i = buildInsights(visits, info, r.from, r.to, today);
  const card = "rounded-2xl border border-line bg-surface p-4";
  return (
    <StaffShell current="/app/reports">
      <ReportsNav current="/app/reports/clients" />
      <main className="mx-auto max-w-5xl space-y-4 px-4 py-4">
        <header className="space-y-2">
          <h1 className="font-display text-3xl">Client insights</h1>
          <p className="text-sm text-muted">{r.from} to {r.to}. Based on completed visits; booked-but-not-done visits don&apos;t count.</p>
          <nav aria-label="Period" className="flex flex-wrap gap-2">
            {RANGES.map(([k, l]) => <Link key={k} href={`/app/reports/clients?range=${k}`} aria-current={r.key === k ? "page" : undefined} className={`rounded-lg px-3 py-1.5 text-sm ${r.key === k ? "bg-surface font-semibold ring-1 ring-foreground" : "border border-line"}`}>{l}</Link>)}
          </nav>
        </header>
        <section aria-label="Totals" className="grid gap-3 sm:grid-cols-3">
          <div className={card}><p className="font-display text-3xl tabular-nums">{i.active}</p><p className="text-sm font-semibold">Active clients</p><p className="text-xs text-muted">A visit in the last 90 days</p></div>
          <div className={card}><p className="font-display text-3xl tabular-nums">{i.firstVisits}</p><p className="text-sm font-semibold">First visits</p><p className="text-xs text-muted">In this period</p></div>
          <div className={card}>
            <p className="font-display text-3xl tabular-nums">{pct(i.cohort.back60, i.cohort.mature)}</p>
            <p className="text-sm font-semibold">Came back within 60 days</p>
            <p className="text-xs text-muted">{i.cohort.mature ? `${i.cohort.back60} of ${i.cohort.mature} first-time clients old enough to tell (${pct(i.cohort.back30, i.cohort.mature)} within 30 days)` : "No first visits from this period are 60 days old yet"}</p>
          </div>
        </section>
        {i.segments.map((s) => (
          <details key={s.key} className={card}>
            <summary className="cursor-pointer">
              <span className="font-semibold">{s.label}</span> <span className="text-muted">· {s.clients.length}</span>
              <span className="block text-sm text-muted">{s.hint}</span>
            </summary>
            {s.clients.length === 0 ? <p className="mt-2 text-sm text-muted">Nobody right now.</p> : (
              <ul className="mt-2 divide-y divide-line text-sm">
                {s.clients.slice(0, 200).map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <Link href={`/app/clients/${c.id}`} className="font-semibold underline">{c.name}</Link>
                    <span className="text-muted">{[c.next && `Next visit ${c.next}`, c.canText ? "OK to text" : "No texts", c.canEmail ? "has email" : null].filter(Boolean).join(" · ")}</span>
                  </li>
                ))}
              </ul>
            )}
          </details>
        ))}
        <p className="text-xs text-muted">Only clients marked “OK to text” can be texted. Notes and contact details stay on each client&apos;s profile and aren&apos;t exported from here.</p>
      </main>
    </StaffShell>
  );
}
