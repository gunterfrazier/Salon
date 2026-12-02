import Link from "next/link";
import { notFound } from "next/navigation";
import { loadPublicBusiness, loadPublicServices } from "@/lib/data/public-booking";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatDay, formatMinutes, todayIn, toHHMM, tzAbbrev, zonedToUtc } from "@/lib/time/zone";
import { waitlistAvailability } from "@/lib/waitlist/availability";
import { cleanWalkinSettings } from "@/lib/walkins/engine";
import { lineBusinessBySlug } from "@/lib/walkins/server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Matching appointment times", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function WaitlistOpeningsPage({ params }: { params: Promise<{ slug: string; token: string }> }) {
  const { slug, token } = await params;
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(token)) notFound();

  const db = createAdminClient();
  const [business, line] = await Promise.all([
    loadPublicBusiness({ slug }),
    lineBusinessBySlug(db, slug),
  ]);
  if (!business || (line && cleanWalkinSettings(line.walkin_settings).mode === "only")) notFound();

  const { data: entry, error } = await db.from("waitlist")
    .select("staff_id,service_ids,weekdays,time_from,time_to,date_from,date_to,status")
    .eq("business_id", business.id).eq("offer_token", token).maybeSingle();
  if (error) throw new Error(error.message);
  if (!entry) notFound();

  const now = new Date();
  const tz = business.timezone;
  const active = entry.status === "active" && entry.date_to >= todayIn(tz, now);
  const { services, openings } = active
    ? await waitlistAvailability(business, await loadPublicServices(business.id), {
      staffId: entry.staff_id, serviceIds: entry.service_ids, weekdays: entry.weekdays,
      timeFrom: entry.time_from, timeTo: entry.time_to, dateFrom: entry.date_from, dateTo: entry.date_to,
    }, now)
    : { services: [], openings: [] };

  const book = `/s/${business.slug}/book`;
  const days = new Map<string, number[]>();
  for (const { date, minutes } of openings) {
    const starts = days.get(date);
    if (starts) starts.push(minutes);
    else days.set(date, [minutes]);
  }
  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <p className="text-sm font-semibold text-muted">{business.name}</p>
      <h1 className="mt-1 text-3xl font-bold tracking-tight">Matching appointment times</h1>
      {services.length > 0 && <p className="mt-2">{services.map((s) => s.name).join(", ")}</p>}
      {days.size > 0 && <p className="mt-2 text-sm text-muted">Times are shown in the salon’s local time. The first to book gets the time.</p>}
      {!active && <p className="mt-3">This waitlist request has closed.</p>}
      {active && !days.size && <p className="mt-3">There are no matching times available right now.</p>}
      {[...days].map(([date, starts]) => (
        <section key={date} className="mt-6 rounded-2xl border border-line bg-surface p-4">
          <h2 className="font-semibold">{formatDay(date, { weekday: "long", month: "long", day: "numeric" })}</h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {starts.map((minutes) => (
              <li key={minutes}>
                <Link prefetch={false} className="staff-control"
                  href={`${book}?services=${entry.service_ids.join(",")}${entry.staff_id ? `&staff=${entry.staff_id}` : ""}&date=${date}&time=${toHHMM(minutes)}`}>
                  {formatMinutes(minutes)} {tzAbbrev(zonedToUtc(date, minutes, tz), tz)}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <Link href={book} className="mt-6 inline-flex min-h-11 items-center underline underline-offset-4">View the full booking calendar</Link>
    </main>
  );
}
