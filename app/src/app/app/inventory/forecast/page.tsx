import Link from "next/link";
import When from "@/components/When";
import { redirect } from "next/navigation";
import { StaffPageHeader } from "@/components/StaffPageHeader";
import { StaffShell } from "@/components/StaffShell";
import { requirePermission } from "@/lib/context";
import { loadStockForecast } from "@/lib/data/stock-forecast";
import { salesProductLabel } from "@/lib/inventory/stock";
import { formatDay, wallParts } from "@/lib/time/zone";

export const metadata = { title: "Service stock forecast" };
export const dynamic = "force-dynamic";

const formatQty = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });
const card = "space-y-3 rounded-2xl border border-line bg-surface p-4";
const dateLabel = (date: string) => formatDay(date, { weekday: "short", month: "short", day: "numeric" });

export default async function StockForecastPage() {
  const ctx = await requirePermission("inventory.view");
  if (!ctx.has("inventory")) redirect("/app/today?off=inventory");
  const forecast = await loadStockForecast(ctx).catch(() => null);
  const tz = ctx.business.timezone;
  return (
    <StaffShell current="/app/inventory">
      <main className="mx-auto max-w-4xl space-y-4 px-4 py-4">
        <StaffPageHeader title="Service stock forecast" description={ctx.business.name} actions={
          <Link href="/app/inventory" className="staff-control">Back to stock</Link>
        } />
        {forecast ? (
          <>
            <section className={card} aria-labelledby="forecast-coverage">
              <h2 id="forecast-coverage" className="text-lg font-bold">{dateLabel(forecast.from)} to {dateLabel(forecast.through)}</h2>
              <p className="text-sm">{forecast.covered} of {forecast.upcoming} upcoming chemical visits have comparable stock records.</p>
              <p className="text-sm text-muted">Estimates use the latest completed visit in the last 180 days with the same client, stylist and chemical services. This forecast covers the calendars you can see. Stock excludes active pickup holds. Incoming shipments are outside this estimate.</p>
              <p className="text-xs text-muted">Checked <When at={forecast.start} tz={tz} as="datetime" />.</p>
            </section>
            {forecast.products.length ? (
              <section className={card} aria-labelledby="forecast-stock">
                <h2 id="forecast-stock" className="text-lg font-bold">Projected stock</h2>
                <ul className="divide-y divide-line">
                  {forecast.products.map((item) => (
                    <li key={item.id} className="space-y-2 py-3">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                        <h3 className="min-w-0 wrap-anywhere font-semibold">{salesProductLabel(forecast.productById.get(item.id)!)}</h3>
                        {item.firstShortage ? <span className="font-semibold text-red-700 dark:text-red-300">Shortage by {dateLabel(wallParts(new Date(item.firstShortage), tz).date)}</span>
                          : item.atReorder ? <span className="text-sm font-semibold">At reorder point</span> : null}
                      </div>
                      <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                        <div><dt className="text-muted">Counted stock</dt><dd>{formatQty.format(item.onHand)}</dd></div>
                        <div><dt className="text-muted">Held for pickup</dt><dd>{formatQty.format(item.reserved)}</dd></div>
                        <div><dt className="text-muted">Estimated use</dt><dd>{formatQty.format(item.demand)}</dd></div>
                        <div><dt className="text-muted">Projected balance</dt><dd>{formatQty.format(item.projected)}</dd></div>
                      </dl>
                      <p className="text-xs text-muted">Container counts across {item.visits} appointment{item.visits === 1 ? "" : "s"} with recorded use.</p>
                    </li>
                  ))}
                </ul>
              </section>
            ) : <p className={card}>{forecast.upcoming ? "There isn’t enough comparable stock history to estimate use for these visits." : "No upcoming chemical visits in this window."}</p>}
            {forecast.incomplete.length > 0 && (
              <section className={card} aria-labelledby="forecast-review">
                <h2 id="forecast-review" className="text-lg font-bold">Visits to review</h2>
                <p className="text-sm text-muted">{forecast.incomplete.length} with missing or incomplete stock history. Check supplies before these visits.</p>
                <ul className="flex flex-wrap gap-2">
                  {forecast.incomplete.slice(0, 12).map((visit) => (
                    <li key={visit.id}><Link className="staff-control" href={`/app/calendar?view=day&date=${wallParts(new Date(visit.start), tz).date}&appointment=${visit.id}`}><When at={visit.start} tz={tz} as="datetime" /></Link></li>
                  ))}
                </ul>
                {forecast.incomplete.length > 12 && <Link href="/app/calendar" className="staff-control">More visits in Calendar</Link>}
              </section>
            )}
          </>
        ) : <p role="alert" className="staff-error">The stock forecast couldn’t load. Refresh to try again.</p>}
      </main>
    </StaffShell>
  );
}
