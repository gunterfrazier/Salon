import Link from "next/link";
import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";
import { fmt } from "@/lib/hairvana/catalog";
import { aging, BUCKETS } from "@/lib/hairvana/finance";
import { openInvoices } from "@/lib/hairvana/finance-server";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIn } from "@/lib/time/zone";
import EmailAll from "./EmailAll";
import FinanceNav from "./FinanceNav";

export const metadata = { title: "Finance" };
export const dynamic = "force-dynamic";
const ZONE = process.env.HQ_TIMEZONE ?? "America/Chicago";

/** Accounts receivable: what each salon owes on account, by how late it is. */
export default async function Receivables() {
  const staff = await requireHq(["finance"]);
  const today = todayIn(ZONE);
  const inv = await openInvoices(createAdminClient());
  const bySalon = new Map<string, { name: string; rows: typeof inv }>();
  for (const i of inv) (bySalon.get(i.business_id) ?? bySalon.set(i.business_id, { name: i.salon, rows: [] }).get(i.business_id)!).rows.push(i);
  const lines = [...bySalon.entries()].map(([id, s]) => ({ id, name: s.name, b: aging(s.rows, today) })).map((r) => ({ ...r, total: r.b.reduce((a, x) => a + x, 0) })).sort((a, b) => (b.b[4] + b.b[3]) - (a.b[4] + a.b[3]) || b.total - a.total);
  const totals = aging(inv, today);
  const all = totals.reduce((a, x) => a + x, 0);
  return (
    <HqShell staff={staff} current="/hq/finance">
      <main className="mx-auto max-w-5xl space-y-4 px-4 py-6">
        <h1 className="text-2xl font-semibold">Finance</h1>
        <FinanceNav current="/hq/finance" />
        <section className="grid gap-2 sm:grid-cols-6">
          <div className="rounded-2xl border border-line bg-surface p-3 sm:col-span-1"><p className="text-xs text-muted">Total owed</p><p className="text-lg font-semibold tabular-nums">{fmt(all)}</p></div>
          {BUCKETS.map((b, i) => <div key={b} className={`rounded-2xl border bg-surface p-3 ${i >= 3 && totals[i] ? "border-red-300 dark:border-red-800" : "border-line"}`}><p className="text-xs text-muted">{b}</p><p className="text-lg font-semibold tabular-nums">{fmt(totals[i])}</p></div>)}
        </section>
        <EmailAll count={lines.length} />
        {!lines.length ? <p className="rounded-2xl border border-line bg-surface p-4 text-sm text-muted">No salon owes anything on account.</p> : (
          <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
            <table className="w-full min-w-[44rem] text-sm">
              <thead className="text-left text-xs text-muted"><tr className="border-b border-line"><th className="p-2.5 font-medium">Salon</th>{BUCKETS.map((b) => <th key={b} className="p-2.5 text-right font-medium">{b}</th>)}<th className="p-2.5 text-right font-medium">Total</th></tr></thead>
              <tbody>{lines.map((r) => <tr key={r.id} className="border-b border-line last:border-0"><td className="p-2.5"><Link className="font-semibold underline" href={`/hq/finance/statement/${r.id}`}>{r.name}</Link></td>{r.b.map((x, i) => <td key={i} className={`p-2.5 text-right tabular-nums ${i >= 3 && x ? "font-semibold text-red-700 dark:text-red-300" : ""}`}>{x ? fmt(x) : "—"}</td>)}<td className="p-2.5 text-right font-semibold tabular-nums">{fmt(r.total)}</td></tr>)}</tbody>
            </table>
          </div>
        )}
      </main>
    </HqShell>
  );
}
