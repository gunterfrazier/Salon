import { TodayAccount } from "@/components/TodayNavigation";
import { membershipsOf } from "@/lib/setup/bootstrap";
import { toBookable } from "@/lib/booking/build";
import { AppNav } from "@/components/AppNav";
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
import TodayView from "./TodayView";

export const metadata = { title: "Today" };
export const dynamic = "force-dynamic";

export default async function TodayPage({ searchParams }: { searchParams: Promise<{ date?: string; denied?: string; staff?: string }> }) {
  const sp = await searchParams;
  const ctx = await getContext();
  const tz = ctx.business.timezone;
  const today = todayIn(tz);
  const date = isDateStr(sp.date) ? sp.date : today;
  // Default to your own day if you take appointments; "all" shows everyone.
  const staffParam = sp.staff === "all" ? null : sp.staff && /^[0-9a-f-]{36}$/.test(sp.staff) ? sp.staff : undefined;
  const first = await loadCalendar(ctx, { from: date, view: "day", staff: staffParam === undefined ? null : staffParam });
  const mineDefault = staffParam === undefined && first.stylists.length > 1 && first.stylists.some((s) => s.id === ctx.staff.id);
  const data = mineDefault ? await loadCalendar(ctx, { from: date, view: "day", staff: ctx.staff.id }) : first;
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
  const canSeeFormula = !!clientId && ctx.can("formulas") && (!visible || visible.has(clientId));
  const stockByClient = new Map(
    ctx.can("inventory.view")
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
    <div className="min-h-dvh md:grid md:grid-cols-[10rem_minmax(0,1fr)] lg:grid-cols-[12rem_minmax(0,1fr)]">
      <AppNav current="/app/today" businessName={ctx.business.name} canSwitch={memberships.length > 1} todayLayout />
      <div className="min-w-0">
        {needsDisplayName(ctx.staff.display_name, ctx.user.email) && (
          <p role="status" className="mx-auto mt-4 max-w-3xl rounded-xl border border-foreground bg-surface px-4 py-3 text-sm">
            You show up on the calendar as &ldquo;{ctx.staff.display_name}&rdquo;.{" "}
            <Link href="/app/account?name=1#name" className="font-semibold underline">Add your name</Link> so clients and coworkers know who you are.
          </p>
        )}
        {sp.denied && (
          <p role="alert" className="mx-auto mt-4 max-w-3xl rounded-xl border border-line bg-surface px-4 py-3 text-sm">
            That page isn&apos;t available for your role. Ask the salon owner if you need it.
          </p>
        )}
        <TodayView
          controls={<TodayAccount salon={ctx.business.name} name={ctx.staff.display_name} canSwitch={memberships.length > 1} />}
          agenda={agenda}
          offer={offer}
          today={today}
          timezone={tz}
          closureLabel={closed ? closure!.label : null}
          supply={Object.fromEntries(supplyEntries)}
          preparation={{ formula: formula?.error ? undefined : formula?.data, stock, hasFormulaAccess: canSeeFormula, hasStockAccess: ctx.can("inventory.view") }}
          stylists={data.can.all ? data.stylists.map((s) => ({ id: s.id, name: s.name })) : []}
          viewStaff={data.viewStaff}
          staffNames={data.stylists.length > 1 && !data.viewStaff ? data.staffNames : null}
        />
      </div>
    </div>
  );
}
