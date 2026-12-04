import { StaffShell } from "@/components/StaffShell";
import { requirePermission } from "@/lib/context";
import { groupCosts, summarizeCosts, visitCost, type CostSummary, type VisitCost } from "@/lib/metrics/costs";
import { loadCostData, loadVisits, parseMetricFilters, pickLocations, reportLocations } from "@/lib/metrics/load";
import { filterVisits, visitTimes } from "@/lib/metrics/visit-times";
import { todayIn } from "@/lib/time/zone";
import Link from "next/link";
import { redirect } from "next/navigation";
import MetricFilters from "../MetricFilters";
import { parseRange } from "../range";
import ReportsNav from "../ReportsNav";

export const metadata = { title: "Costs" };
export const dynamic = "force-dynamic";

type SP = { range?: string; from?: string; to?: string; loc?: string; staff?: string; svc?: string | string[] };

const money = (c: number) => (c < 0 ? "-" : "") + "$" + (Math.abs(c) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (n: number | null) => (n === null ? "—" : `${n}%`);

/** Labor and materials against service revenue, per visit, stylist and service. Shows pay, so it's for those who manage the team. */
export default async function CostsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const ctx = await requirePermission("reports.view");
  if (!ctx.can("team.manage")) redirect("/app/reports?denied=1");
  const sp = await searchParams;
  const r = parseRange(sp, todayIn(ctx.business.timezone));
  const all = await reportLocations(ctx);
  const locs = pickLocations(all, sp.loc, ctx.business.id);
  const data = await loadVisits(ctx, locs, r.from, r.to);
  const f = parseMetricFilters(sp, data.staff, data.services);
  const cd = await loadCostData(ctx, locs, data.rows.map((v) => v.id));

  const costOf = new Map<string, VisitCost>();
  for (const v of data.rows) {
    const t = visitTimes(v);
    costOf.set(v.id, visitCost({
      revenueCents: Math.max(0, cd.paid.get(v.id) ?? (v.quotedCents || v.listCents)),
      minutes: t.chair ?? t.booked,
      pay: cd.pay.get(v.staffId) ?? null,
      loggedMaterialsCents: cd.materials.has(v.id) ? cd.materials.get(v.id)! : null,
      standardMaterialsCents: v.serviceIds.reduce((a, id) => a + (cd.standard.get(id) ?? 0), 0),
    }));
  }
  const rows = filterVisits(data.rows, f);
  const c = (v: { id: string }) => costOf.get(v.id)!;
  const total = summarizeCosts(rows.map(c));
  const salon = summarizeCosts(data.rows.map(c));
  const filtered = !!f.staffId || f.services.length > 0;
  const names = new Map(data.staff.map((s) => [s.id, s.name]));
  const byStaff = groupCosts(rows, (v) => v.staffId, c);
  const byServices = groupCosts(rows, (v) => v.services.join(" + "), c);
  const noStandard = data.services.length > 0 && [...cd.standard.values()].every((x) => x === 0);

  return (
    <StaffShell current="/app/reports">
      <ReportsNav current="/app/reports/costs" />
      <main className="mx-auto max-w-5xl space-y-5 px-4 py-5">
        <header>
          <h1 className="text-2xl font-semibold">Costs</h1>
          <p className="text-sm text-muted">
            What completed visits cost in labor and materials, against service revenue. Labor is each stylist&rsquo;s commission and hourly pay for the visit; booth renters cost the salon nothing per visit. Tips aren&rsquo;t counted. Materials are what was logged to the visit, otherwise the service&rsquo;s standard materials cost.
          </p>
        </header>

        <MetricFilters action="/app/reports/costs" range={r.key} from={r.from} to={r.to} locations={all} loc={locs.length > 1 ? "all" : locs[0].id}
          staff={data.staff.filter((s) => locs.some((l) => l.id === s.businessId))} staffId={f.staffId} services={data.services} picked={f.services} />

        {noStandard && (
          <p className="rounded-2xl border border-line bg-surface p-3 text-sm">
            No standard materials costs are set yet. Add them under <Link className="font-semibold underline" href="/app/settings/services">Settings → Services</Link> (Materials cost) so visits without logged color or product still count materials.
          </p>
        )}

        {total.visits === 0 ? (
          <section className="rounded-2xl border border-line bg-surface p-4">
            <h2 className="font-semibold">No completed visits for these filters</h2>
            <p className="mt-1 text-sm text-muted">Try a longer date range or fewer filters.</p>
          </section>
        ) : (
          <>
            <section aria-label="Totals" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Stat label="Service revenue" value={money(total.revenueCents)} sub={`${total.visits} visits · ${money(total.perVisit!.revenueCents)} each`} compare={filtered && salon.perVisit ? `${money(salon.perVisit.revenueCents)} each` : null} />
              <Stat label="Labor" value={money(total.laborCents)} sub={`${pct(total.laborPct)} of revenue · ${money(total.perVisit!.laborCents)} a visit`} compare={filtered ? pct(salon.laborPct) : null} />
              <Stat label="Materials" value={money(total.materialsCents)} sub={`${pct(total.materialsPct)} of revenue · ${total.loggedVisits} of ${total.visits} logged`} compare={filtered ? pct(salon.materialsPct) : null} />
              <Stat label="Left after costs" value={money(total.profitCents)} sub={`${pct(total.margin)} margin · ${money(total.perVisit!.profitCents)} a visit`} compare={filtered ? pct(salon.margin) : null} />
            </section>
            {filtered && <p className="text-xs text-muted">Gray numbers are the salon-wide figures for these dates and locations.</p>}

            <Table title="By stylist" head="Stylist" rows={byStaff.map((g) => ({ key: g.key, label: names.get(g.key) ?? "Former team member", s: g.summary }))} />
            <Table title="By services performed" head="Services" rows={byServices.slice(0, 30).map((g) => ({ key: g.key, label: g.key, s: g.summary }))} />
            <p className="text-xs text-muted">Revenue is what was paid for the services (deposits included, refunds taken off), or the quoted price when nothing was recorded. Hourly pay uses the time in chair when the visit was timed, otherwise the booked time.</p>
          </>
        )}
      </main>
    </StaffShell>
  );
}

function Stat({ label, value, sub, compare }: { label: string; value: string; sub: string; compare?: string | null }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      <p className="text-xs text-muted">{sub}</p>
      {compare && <p className="text-xs text-muted">Salon: {compare}</p>}
    </div>
  );
}

function Table({ title, head, rows }: { title: string; head: string; rows: { key: string; label: string; s: CostSummary }[] }) {
  return (
    <section className="space-y-2">
      <h2 className="font-semibold">{title}</h2>
      <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
        <table className="w-full min-w-[44rem] text-sm">
          <thead className="text-left text-xs text-muted">
            <tr className="border-b border-line">
              <th className="p-2.5 font-medium">{head}</th>
              <th className="p-2.5 text-right font-medium">Visits</th>
              <th className="p-2.5 text-right font-medium">Revenue</th>
              <th className="p-2.5 text-right font-medium">Labor</th>
              <th className="p-2.5 text-right font-medium">Materials</th>
              <th className="p-2.5 text-right font-medium">Left</th>
              <th className="p-2.5 text-right font-medium">Margin</th>
              <th className="p-2.5 text-right font-medium">Per visit</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ key, label, s }) => (
              <tr key={key} className="border-b border-line last:border-0">
                <td className="p-2.5">{label}</td>
                <td className="p-2.5 text-right tabular-nums">{s.visits}</td>
                <td className="p-2.5 text-right tabular-nums">{money(s.revenueCents)}</td>
                <td className="p-2.5 text-right tabular-nums">{money(s.laborCents)}</td>
                <td className="p-2.5 text-right tabular-nums">{money(s.materialsCents)}</td>
                <td className={`p-2.5 text-right tabular-nums ${s.profitCents < 0 ? "font-semibold text-red-700 dark:text-red-300" : ""}`}>{money(s.profitCents)}</td>
                <td className="p-2.5 text-right tabular-nums">{pct(s.margin)}</td>
                <td className="p-2.5 text-right tabular-nums text-muted">{s.perVisit ? money(s.perVisit.profitCents) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
