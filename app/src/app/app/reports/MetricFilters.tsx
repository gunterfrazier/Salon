import type { RangeKey } from "@/lib/reports/build";

const RANGES: { key: RangeKey; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "week", label: "This week" },
  { key: "month", label: "This month" },
  { key: "last_month", label: "Last month" },
  { key: "quarter", label: "This quarter" },
  { key: "year", label: "This year" },
  { key: "last_year", label: "Last year" },
  { key: "custom", label: "Pick dates" },
];

const field = "min-h-10 rounded-lg border border-line bg-background px-3 text-sm";

/**
 * Filters for the metric pages: dates, location, stylist and the services
 * performed. A plain form, so the choices stay in the address and can be shared.
 */
export default function MetricFilters({ action, range, from, to, locations, loc, staff, staffId, services, picked }: {
  action: string;
  range: RangeKey;
  from: string;
  to: string;
  locations: { id: string; name: string }[];
  loc: string;
  staff: { id: string; name: string }[];
  staffId: string | null;
  services: string[];
  picked: string[];
}) {
  return (
    <form action={action} method="get" className="space-y-3 rounded-2xl border border-line bg-surface p-3 sm:p-4" aria-label="Filters">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="grid gap-1 text-sm font-medium">
          Dates
          <select name="range" defaultValue={range} className={field}>
            {RANGES.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
          </select>
        </label>
        {locations.length > 1 ? (
          <label className="grid gap-1 text-sm font-medium">
            Location
            <select name="loc" defaultValue={loc} className={field}>
              <option value="all">All locations</option>
              {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </label>
        ) : (
          <input type="hidden" name="loc" value={loc} />
        )}
        <label className="grid gap-1 text-sm font-medium">
          Stylist
          <select name="staff" defaultValue={staffId ?? ""} className={field}>
            <option value="">Everyone</option>
            {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <details className="relative text-sm">
          <summary className={`${field} flex cursor-pointer items-center justify-between font-medium`}>
            <span className="truncate">{picked.length ? picked.join(" + ") : "All services"}</span>
            <span aria-hidden="true">▾</span>
          </summary>
          <div className="absolute z-20 mt-1 max-h-72 w-full min-w-64 overflow-y-auto rounded-xl border border-line bg-surface p-2 shadow-xl">
            <p className="px-1 pb-1 text-xs text-muted">Visits that included all checked services</p>
            {services.length === 0 && <p className="px-1 text-muted">No services in this range.</p>}
            {services.map((s) => (
              <label key={s} className="flex min-h-9 items-center gap-2 rounded px-1 hover:bg-background">
                <input type="checkbox" name="svc" value={s} defaultChecked={picked.includes(s)} />
                {s}
              </label>
            ))}
          </div>
        </details>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm font-medium">
          From
          <input type="date" name="from" defaultValue={from} className={field} />
        </label>
        <label className="grid gap-1 text-sm font-medium">
          To
          <input type="date" name="to" defaultValue={to} className={field} />
        </label>
        <p className="w-full text-xs text-muted sm:w-auto sm:flex-1">Dates apply when Dates is set to Pick dates.</p>
        <button type="submit" className="staff-primary">Show</button>
        <a href={action} className="min-h-10 rounded-lg border border-line px-3 py-2 text-sm">Reset</a>
      </div>
    </form>
  );
}
