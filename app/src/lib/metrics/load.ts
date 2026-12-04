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

export interface VisitCostData {
  /** Service revenue per visit (service, deposit and balance payments), when anything was paid. */
  paid: Map<string, number>;
  /** Color and product logged per visit, at cost. */
  materials: Map<string, number>;
  /** Standard materials cost per service. */
  standard: Map<string, number>;
  pay: Map<string, { payType: string; commissionPct: number | null; hourlyCents: number | null }>;
}

/** What the cost tracker needs on top of the visits: payments, logged materials, standard costs and pay setups. */
export async function loadCostData(ctx: Ctx, locs: ReportLocation[], visitIds: string[]): Promise<VisitCostData> {
  const ids = locs.map((l) => l.id);
  const paid = new Map<string, number>();
  const materials = new Map<string, number>();
  const moves: { product_id: string; change: number; appointment_id: string }[] = [];
  for (let i = 0; i < visitIds.length; i += 400) {
    const chunk = visitIds.slice(i, i + 400);
    const [p, m] = await Promise.all([
      ctx.supabase.from("payments").select("appointment_id,kind,amount_cents").in("appointment_id", chunk).in("kind", ["service", "deposit", "balance", "refund"]).in("status", ["succeeded", "refunded"]),
      ctx.supabase.from("stock_moves").select("product_id,change,appointment_id").in("appointment_id", chunk).eq("reason", "used"),
    ]);
    for (const r of p.data ?? []) {
      const sign = r.kind === "refund" ? -Math.abs(r.amount_cents as number) : (r.amount_cents as number);
      paid.set(r.appointment_id as string, (paid.get(r.appointment_id as string) ?? 0) + sign);
    }
    moves.push(...((m.data ?? []) as typeof moves));
  }
  const productIds = [...new Set(moves.map((m) => m.product_id))];
  const cost = new Map<string, number>();
  for (let i = 0; i < productIds.length; i += 400) {
    const { data } = await ctx.supabase.from("products").select("id,cost_cents").in("id", productIds.slice(i, i + 400));
    for (const p of data ?? []) cost.set(p.id as string, (p.cost_cents as number | null) ?? 0);
  }
  for (const m of moves) {
    const used = Math.max(0, -Number(m.change)) * (cost.get(m.product_id) ?? 0);
    materials.set(m.appointment_id, (materials.get(m.appointment_id) ?? 0) + used);
  }
  const [svc, staff] = await Promise.all([
    ctx.supabase.from("services").select("id,materials_cents").in("business_id", ids),
    ctx.supabase.from("staff").select("id,pay_type,service_commission_pct,hourly_rate_cents").in("business_id", ids),
  ]);
  return {
    paid,
    materials,
    standard: new Map((svc.data ?? []).map((s) => [s.id as string, (s.materials_cents as number | null) ?? 0])),
    pay: new Map((staff.data ?? []).map((s) => [s.id as string, { payType: (s.pay_type as string) ?? "none", commissionPct: s.service_commission_pct == null ? null : Number(s.service_commission_pct), hourlyCents: s.hourly_rate_cents as number | null }])),
  };
}
