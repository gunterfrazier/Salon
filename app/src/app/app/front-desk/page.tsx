import Link from "next/link";
import { StaffPageHeader } from "@/components/StaffPageHeader";
import { Icon } from "@/components/TabBar";
import { StaffShell } from "@/components/StaffShell";
import { requirePermission } from "@/lib/context";

export const metadata = { title: "Front desk" };
export const dynamic = "force-dynamic";

const card = "rounded-2xl border border-line bg-surface p-4 sm:p-5";
const btn = "inline-flex min-h-11 items-center rounded-lg border border-line px-3 py-2 text-sm font-semibold hover:bg-background";

/** For the salon's own devices: the check-in kiosk and the screens around the salon. */
export default async function FrontDeskPage() {
  const ctx = await requirePermission(["booking.manage", "calendar.all"]);
  const kiosk = ctx.can("booking.manage");
  const manage = ctx.can("settings.salon");
  const { data } = await ctx.supabase.from("screens").select("id,name,audience").eq("business_id", ctx.business.id).order("sort").order("created_at");
  const screens = data ?? [];
  return (
    <StaffShell current="/app/front-desk">
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-4">
        <StaffPageHeader title="Front desk" description="Open the check-in kiosk or manage the displays around your salon." />
        {kiosk && (
          <section className={`${card} flex flex-wrap items-center gap-4`}>
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-water text-[#2c182d]"><Icon name="book" /></span>
            <div className="min-w-0 flex-1 basis-52">
              <h2 className="text-lg font-semibold">Check-in kiosk</h2>
              <p className="text-sm text-muted">Clients can check in and complete outstanding forms on this device.</p>
            </div>
            <Link href="/app/kiosk" className="inline-flex min-h-11 items-center rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-on-accent">Open kiosk</Link>
          </section>
        )}
        <section className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">Screens</h2>
            {manage && <Link href="/app/screens" className={`${btn} bg-surface`}>Set up screens</Link>}
          </div>
          {screens.length ? (
            <ul className="grid gap-3 sm:grid-cols-2">
              {screens.map((s) => (
                <li key={s.id} className={card}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="break-words font-semibold">{s.name}</p>
                    <p className="rounded-full bg-background px-2 py-1 text-xs font-semibold text-muted">{s.audience === "staff" ? "Staff only" : "Public"}</p>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link href={`/app/screens/${s.id}/play`} className={btn}>Open on this device</Link>
                    <Link href={`/app/screens/${s.id}/remote`} className={btn}>Remote</Link>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className={`${card} text-sm text-muted`}>{manage ? "No screens yet. Set up a front-window sign, a waiting-area TV or a stylist station under Screens." : "No screens set up yet. Ask the salon owner."}</p>
          )}
        </section>
      </main>
    </StaffShell>
  );
}
