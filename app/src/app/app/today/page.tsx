import { StaffAccount } from "@/components/StaffNavigation";
import { membershipsOf } from "@/lib/setup/bootstrap";
import { toBookable } from "@/lib/booking/build";
import { StaffShell } from "@/components/StaffShell";
import { getContext } from "@/lib/context";
import { loadCalendar } from "@/lib/data/calendar";
import { lastFormulaStock } from "@/lib/data/inventory";
import { closureForDate } from "@/lib/schedule/holidays";
import { buildAgenda, nextActionable } from "@/lib/today/agenda";
import { asDoneBy, hoursFor, offersAll } from "@/lib/staff/stylists";
import { isDateStr, todayIn } from "@/lib/time/zone";
import Link from "next/link";
import { needsDisplayName } from "@/lib/staff/names";
import { visibleClientIds } from "@/lib/data/client-scope";
import { featureInfo, isFeature } from "@/lib/features/catalog";
import { setupStatus } from "@/lib/setup/status";
import { redirect } from "next/navigation";
import TodayView from "./TodayView";

export const metadata = { title: "Today" };
export const dynamic = "force-dynamic";

export default async function TodayPage({ searchParams }: { searchParams: Promise<{ date?: string; denied?: string; staff?: string; off?: string }> }) {
  const sp = await searchParams;
  const ctx = await getContext();
  // Setup not finished: it opens by itself the first time, then Today offers to resume it.
  const setup = ctx.staff.role === "owner" ? await setupStatus(ctx.business.id) : null;
  if (setup && !setup.seen) redirect("/app/setup");
  const tz = ctx.business.timezone;
  const today = todayIn(tz);
  const date = isDateStr(sp.date) ? sp.date : today;
  // Default to your own day if you take appointments; "all" shows everyone.
  const staffParam = sp.staff === "all" ? null : sp.staff && /^[0-9a-f-]{36}$/.test(sp.staff) ? sp.staff : undefined;
  const data = await loadCalendar(ctx, { from: date, view: "day", staff: staffParam, preferOwn: staffParam === undefined });
  const viewed = data.stylists.find((s) => s.id === data.viewStaff) ?? (data.stylists.length === 1 ? data.stylists[0] : null);
  const closure = closureForDate(date, tz, data.holidays, data.daysOff);
  const closed = !!closure && closure.kind !== "blocked_hours";
  const now = new Date();
  const agenda = buildAgenda({ ...data, hours: hoursFor(viewed, data.hours) }, date, now, closed, !!viewed);
  const gap = viewed && ctx.can("settings.salon") ? agenda.gaps.find((item) => item.start >= now) : undefined;
  const eligible = gap && viewed ? asDoneBy(data.services
    .filter((service) => service.bookable_online && !service.is_add_on && offersAll(viewed, [service.id]))
    .map(toBookable), viewed) : [];
  const suggestion = eligible
    .map((service) => ({ name: service.name, minutes: service.active + service.processing + service.finish }))
    .filter((service) => service.minutes > 0 && service.minutes <= (gap?.minutes ?? 0))
    .sort((a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name))[0];
  const offer = gap && suggestion ? { start: gap.start, minutes: gap.minutes, service: suggestion } : undefined;
  const next = nextActionable(agenda);
  const visible = await visibleClientIds(ctx);
  const clientId = next?.appt.clientId;
  const canSeeFormula = !!clientId && ctx.can("formulas") && ctx.has("formulas") && (!visible || visible.has(clientId));
  const stockByClient = new Map(
    ctx.can("inventory.view") && ctx.has("inventory")
      ? [...new Set(agenda.items.filter((item) => item.when !== "done" || item === next).map((item) => item.appt.clientId))]
          .filter((id) => !visible || visible.has(id))
          .map((id) => [id, lastFormulaStock(ctx.supabase, ctx.business.id, id).catch(() => null)] as const)
      : [],
  );
  const [formula, stock, supplyEntries, memberships] = await Promise.all([
    canSeeFormula
      ? ctx.supabase.from("color_formulas").select("formula_text,developer").eq("business_id", ctx.business.id).eq("client_id", clientId).order("created_at", { ascending: false }).limit(1).maybeSingle()
      : null,
    clientId ? stockByClient.get(clientId) ?? null : null,
    Promise.all([...stockByClient].map(async ([id, result]) => [id, (await result)?.warnings ?? []] as const)),
    membershipsOf(ctx.user.id),
  ]);

  return (
    <StaffShell current="/app/today" canSwitch={memberships.length > 1} accountInContent>
      {needsDisplayName(ctx.staff.display_name, ctx.user.email) && (
        <p role="status" className="mx-auto mt-4 max-w-3xl rounded-xl border border-foreground bg-surface px-4 py-3 text-sm">
          You show up on the calendar as &ldquo;{ctx.staff.display_name}&rdquo;.{" "}
          <Link href="/app/account?name=1#name" className="font-semibold underline">Add your name</Link> so clients and coworkers know who you are.
        </p>
      )}
      {setup && (
        <p role="status" className="mx-auto mt-4 flex max-w-3xl flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-foreground bg-surface px-4 py-3 text-sm">
          <span>Your salon setup isn&apos;t finished.</span>
          <Link href="/app/setup" className="font-semibold underline">Resume setup</Link>
        </p>
      )}
      {sp.off && isFeature(sp.off) && (
        <p role="alert" className="mx-auto mt-4 max-w-3xl rounded-xl border border-line bg-surface px-4 py-3 text-sm">
          {featureInfo(sp.off).label} is turned off for this salon. Ask the owner if you need it.
        </p>
      )}
      {sp.denied && (
        <p role="alert" className="mx-auto mt-4 max-w-3xl rounded-xl border border-line bg-surface px-4 py-3 text-sm">
          That page isn&apos;t available for your role. Ask the salon owner if you need it.
        </p>
      )}
      <TodayView
        controls={<StaffAccount salon={ctx.business.name} name={ctx.staff.display_name} canSwitch={memberships.length > 1} />}
        agenda={agenda}
        offer={offer}
        today={today}
        timezone={tz}
        closureLabel={closed ? closure!.label : null}
        supply={Object.fromEntries(supplyEntries)}
        preparation={{ formula: formula?.error ? undefined : formula?.data, stock, hasFormulaAccess: canSeeFormula, hasStockAccess: ctx.can("inventory.view") && ctx.has("inventory") }}
        stylists={data.can.all ? data.stylists.map((s) => ({ id: s.id, name: s.name })) : []}
        viewStaff={data.viewStaff}
        staffNames={data.stylists.length > 1 && !data.viewStaff ? data.staffNames : null}
      />
    </StaffShell>
  );
}
