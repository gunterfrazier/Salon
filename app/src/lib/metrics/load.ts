import "server-only";
import type { Ctx } from "../context";
import { ownedSalons } from "../locations/server";
import { addDays, zonedToUtc, type DateStr } from "../time/zone";
import type { VisitRow } from "./visit-times";

export interface ReportLocation {
  id: string;
  name: string;
  timezone: string;
}

/**
 * Locations this person can report on: their salon, plus the group's other
 * locations they own (an owner of several sees them all).
 */
export async function reportLocations(ctx: Ctx): Promise<ReportLocation[]> {
  const here = { id: ctx.business.id, name: ctx.business.name, timezone: ctx.business.timezone };
  if (!ctx.business.group_id || ctx.staff.role !== "owner") return [here];
  const owned = (await ownedSalons(ctx.supabase, ctx.user.id)).filter((s) => s.group_id === ctx.business.group_id);
  if (owned.length < 2) return [here];
  const { data } = await ctx.supabase.from("businesses").select("id,name,timezone").in("id", owned.map((s) => s.id)).order("name");
  const list = (data ?? []).map((b) => ({ id: b.id as string, name: b.name as string, timezone: b.timezone as string }));
  return list.some((l) => l.id === here.id) ? list : [here, ...list];
}

/** ?loc=all, a location id, or this salon. */
export function pickLocations(all: ReportLocation[], loc: string | undefined, current: string): ReportLocation[] {
  if (loc === "all" && all.length > 1) return all;
  return all.filter((l) => l.id === (all.some((x) => x.id === loc) ? loc : current));
}

export interface VisitData {
  rows: (VisitRow & { serviceIds: string[]; listCents: number; quotedCents: number })[];
  staff: { id: string; name: string; businessId: string }[];
  services: string[];
}

/** Completed visits in the range (by appointment day, in each location's time zone), with services and arrival times. */
export async function loadVisits(ctx: Ctx, locs: ReportLocation[], from: DateStr, to: DateStr): Promise<VisitData> {
  const ids = locs.map((l) => l.id);
  const [visits, staff] = await Promise.all([
    Promise.all(
      locs.map(async (l) => {
        const { data, error } = await ctx.supabase
          .from("appointments")
          .select("id,business_id,staff_id,start_at,end_at,arrived_at,started_at,checked_out_at,appointment_services(service_id,list_price_cents,price_quoted_cents,services(name))")
          .eq("business_id", l.id)
          .eq("status", "completed")
          .gte("start_at", zonedToUtc(from, 0, l.timezone).toISOString())
          .lt("start_at", zonedToUtc(addDays(to, 1), 0, l.timezone).toISOString())
          .order("start_at")
          .limit(20000);
        if (error) throw new Error(error.message);
        return data ?? [];
      }),
    ).then((x) => x.flat()),
    ctx.supabase.from("staff").select("id,display_name,business_id").in("business_id", ids).order("display_name"),
  ]);
  // Walk-ins: the time they joined the line is when they arrived.
  const apptIds = visits.map((v) => v.id as string);
  const joined = new Map<string, string>();
  for (let i = 0; i < apptIds.length; i += 500) {
    const { data } = await ctx.supabase.from("walkins").select("appointment_id,joined_at").in("appointment_id", apptIds.slice(i, i + 500));
    for (const w of data ?? []) if (w.appointment_id && w.joined_at) joined.set(w.appointment_id as string, w.joined_at as string);
  }
  type Svc = { service_id: string; list_price_cents: number; price_quoted_cents: number; services: { name: string } | null };
  const rows = visits.map((v) => {
    const svcs = ((v.appointment_services ?? []) as unknown as Svc[]);
    return {
      id: v.id as string,
      businessId: v.business_id as string,
      staffId: v.staff_id as string,
      startAt: v.start_at as string,
      endAt: v.end_at as string,
      arrivedAt: (v.arrived_at as string | null) ?? joined.get(v.id as string) ?? null,
      startedAt: v.started_at as string | null,
      checkedOutAt: v.checked_out_at as string | null,
      services: [...new Set(svcs.map((s) => s.services?.name ?? "Service"))].sort(),
      serviceIds: svcs.map((s) => s.service_id),
      listCents: svcs.reduce((a, s) => a + (s.list_price_cents ?? 0), 0),
      quotedCents: svcs.reduce((a, s) => a + (s.price_quoted_cents ?? 0), 0),
    };
  });
  return {
    rows,
    staff: (staff.data ?? []).map((s) => ({ id: s.id as string, name: s.display_name as string, businessId: s.business_id as string })),
    services: [...new Set(rows.flatMap((r) => r.services))].sort(),
  };
}

/** Filters from the URL: ?staff=…&svc=Women's Cut&svc=Gloss */
export function parseMetricFilters(sp: { staff?: string; svc?: string | string[] }, staff: { id: string }[], services: string[]) {
  const svc = (Array.isArray(sp.svc) ? sp.svc : sp.svc ? [sp.svc] : []).filter((s) => services.includes(s)).slice(0, 6);
  return { staffId: staff.some((s) => s.id === sp.staff) ? sp.staff! : null, services: svc };
}
