import { StaffShell } from "@/components/StaffShell";
import { requirePermission } from "@/lib/context";
import { loadVisits, parseMetricFilters, pickLocations, reportLocations } from "@/lib/metrics/load";
import { filterVisits, fmtMinutes, groupTimes, summarizeTimes, visitTimes, type TimeSummary } from "@/lib/metrics/visit-times";
import { todayIn } from "@/lib/time/zone";
import MetricFilters from "../MetricFilters";
import { parseRange } from "../range";
import ReportsNav from "../ReportsNav";

export const metadata = { title: "Time in chair" };
export const dynamic = "force-dynamic";

type SP = { range?: string; from?: string; to?: string; loc?: string; staff?: string; svc?: string | string[] };

/** How long clients wait and how long visits take, against the time booked. */
export default async function TimeInChairPage({ searchParams }: { searchParams: Promise<SP> }) {
  const ctx = await requirePermission("reports.view");
  const sp = await searchParams;
  const r = parseRange(sp, todayIn(ctx.business.timezone));
  const all = await reportLocations(ctx);
  const locs = pickLocations(all, sp.loc, ctx.business.id);
  const data = await loadVisits(ctx, locs, r.from, r.to);
  const f = parseMetricFilters(sp, data.staff, data.services);
  const rows = filterVisits(data.rows, f);
  const total = summarizeTimes(rows);
  const salon = summarizeTimes(data.rows);
  const names = new Map(data.staff.map((s) => [s.id, s.name]));
  const byStaff = groupTimes(rows, (v) => v.staffId);
  const byServices = groupTimes(rows, (v) => v.services.join(" + "));
  const recent = [...rows].filter((v) => v.checkedOutAt).sort((a, b) => b.startAt.localeCompare(a.startAt)).slice(0, 40);
  const tz = locs[0]?.timezone ?? ctx.business.timezone;
  const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-US", { timeZone: tz, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "—");
  const clock = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }) : "—");
  const filtered = !!f.staffId || f.services.length > 0;

  return (
    <StaffShell current="/app/reports">
      <ReportsNav current="/app/reports/time" />
      <main className="mx-auto max-w-5xl space-y-5 px-4 py-5">
        <header>
          <h1 className="text-2xl font-semibold">Time in chair</h1>
          <p className="text-sm text-muted">
            How long clients wait and how long visits take, compared with the time booked. Times come from Checked in, In service and Checkout, as your team taps them.
          </p>
        </header>

        <MetricFilters action="/app/reports/time" range={r.key} from={r.from} to={r.to} locations={all} loc={locs.length > 1 ? "all" : locs[0].id}
          staff={data.staff.filter((s) => locs.some((l) => l.id === s.businessId))} staffId={f.staffId} services={data.services} picked={f.services} />

        {total.timed === 0 ? (
          <section className="rounded-2xl border border-line bg-surface p-4">
            <h2 className="font-semibold">No timed visits for these filters yet</h2>
            <p className="mt-1 text-sm text-muted">
              {total.visits ? `${total.visits} completed visit${total.visits === 1 ? "" : "s"} had no In service time. ` : ""}
              Times are kept from now on whenever someone taps Checked in, then In service, then checks the client out. Visits before that weren&rsquo;t timed.
            </p>
          </section>
        ) : (
          <>
            <section aria-label="Averages" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Stat label="Time in chair" value={fmtMinutes(total.avgChair)} sub={`Booked ${fmtMinutes(total.avgBooked)} · ${fmtMinutes(total.avgOverBooked, true)} on average`} tone={(total.avgOverBooked ?? 0) > 5 ? "warn" : "ok"} compare={filtered ? fmtMinutes(salon.avgChair) : null} />
              <Stat label="Wait past appointment time" value={fmtMinutes(total.avgWaitPastAppt)} sub={`${total.startedOnTime ?? 0}% started within 5 min`} tone={(total.avgWaitPastAppt ?? 0) > 10 ? "warn" : "ok"} compare={filtered ? fmtMinutes(salon.avgWaitPastAppt) : null} />
              <Stat label="Appointment time to checkout" value={fmtMinutes(total.avgApptToCheckout)} sub="From the booked start to paying" compare={filtered ? fmtMinutes(salon.avgApptToCheckout) : null} />
              <Stat label="Wait from arrival" value={fmtMinutes(total.avgWaitFromArrival)} sub="Checked in to In service" compare={filtered ? fmtMinutes(salon.avgWaitFromArrival) : null} />
              <Stat label="Total time in salon" value={fmtMinutes(total.avgTotal)} sub="Checked in to checkout" compare={filtered ? fmtMinutes(salon.avgTotal) : null} />
              <Stat label="Finished within booked time" value={`${total.withinBooked ?? 0}%`} sub={`${total.timed} of ${total.visits} visits timed`} />
            </section>
            {filtered && <p className="text-xs text-muted">Gray numbers are the average for everyone in these dates and locations.</p>}

            <Table title="By stylist" head="Stylist" rows={byStaff.map((g) => ({ key: g.key, label: names.get(g.key) ?? "Former team member", s: g.summary }))} />
            <Table title="By services performed" head="Services" rows={byServices.slice(0, 30).map((g) => ({ key: g.key, label: g.key, s: g.summary }))} />

            <section className="space-y-2">
              <h2 className="font-semibold">Recent visits</h2>
              <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
                <table className="w-full min-w-[44rem] text-sm">
                  <thead className="text-left text-xs text-muted">
                    <tr className="border-b border-line">
                      <th className="p-2.5 font-medium">Appointment</th><th className="p-2.5 font-medium">Stylist</th><th className="p-2.5 font-medium">Services</th>
                      <th className="p-2.5 font-medium">Arrived</th><th className="p-2.5 font-medium">Started</th><th className="p-2.5 font-medium">Checked out</th>
                      <th className="p-2.5 text-right font-medium">Chair</th><th className="p-2.5 text-right font-medium">Booked</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recent.map((v) => {
                      const t = visitTimes(v);
                      const over = t.chair !== null && t.chair - t.booked > 5;
                      return (
                        <tr key={v.id} className="border-b border-line last:border-0">
                          <td className="p-2.5 whitespace-nowrap">{when(v.startAt)}</td>
                          <td className="p-2.5">{names.get(v.staffId) ?? "—"}</td>
                          <td className="p-2.5">{v.services.join(" + ")}</td>
                          <td className="p-2.5 whitespace-nowrap">{clock(v.arrivedAt)}</td>
                          <td className="p-2.5 whitespace-nowrap">{clock(v.startedAt)}</td>
                          <td className="p-2.5 whitespace-nowrap">{clock(v.checkedOutAt)}</td>
                          <td className={`p-2.5 text-right tabular-nums ${over ? "font-semibold text-amber-700 dark:text-amber-300" : ""}`}>{fmtMinutes(t.chair)}</td>
                          <td className="p-2.5 text-right tabular-nums text-muted">{fmtMinutes(t.booked)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </main>
    </StaffShell>
  );
}

function Stat({ label, value, sub, tone, compare }: { label: string; value: string; sub: string; tone?: "ok" | "warn"; compare?: string | null }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${tone === "warn" ? "text-amber-700 dark:text-amber-300" : ""}`}>
        {value}
        {compare && <span className="ml-2 text-sm font-normal text-muted">vs {compare}</span>}
      </p>
      <p className="text-xs text-muted">{sub}</p>
    </div>
  );
}

function Table({ title, head, rows }: { title: string; head: string; rows: { key: string; label: string; s: TimeSummary }[] }) {
  return (
    <section className="space-y-2">
      <h2 className="font-semibold">{title}</h2>
      <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
        <table className="w-full min-w-[40rem] text-sm">
          <thead className="text-left text-xs text-muted">
            <tr className="border-b border-line">
              <th className="p-2.5 font-medium">{head}</th>
              <th className="p-2.5 text-right font-medium">Visits</th>
              <th className="p-2.5 text-right font-medium">Wait</th>
              <th className="p-2.5 text-right font-medium">In chair</th>
              <th className="p-2.5 text-right font-medium">Booked</th>
              <th className="p-2.5 text-right font-medium">Difference</th>
              <th className="p-2.5 text-right font-medium">On time</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ key, label, s }) => (
              <tr key={key} className="border-b border-line last:border-0">
                <td className="p-2.5">{label}</td>
                <td className="p-2.5 text-right tabular-nums">{s.timed}<span className="text-muted">/{s.visits}</span></td>
                <td className="p-2.5 text-right tabular-nums">{fmtMinutes(s.avgWaitPastAppt)}</td>
                <td className="p-2.5 text-right tabular-nums">{fmtMinutes(s.avgChair)}</td>
                <td className="p-2.5 text-right tabular-nums text-muted">{fmtMinutes(s.avgBooked)}</td>
                <td className={`p-2.5 text-right tabular-nums ${(s.avgOverBooked ?? 0) > 5 ? "font-semibold text-amber-700 dark:text-amber-300" : ""}`}>{fmtMinutes(s.avgOverBooked, true)}</td>
                <td className="p-2.5 text-right tabular-nums">{s.withinBooked === null ? "—" : `${s.withinBooked}%`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
