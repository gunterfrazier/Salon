import "server-only";
import type { Ctx } from "../context";
import { calendarStaff } from "../data/calendar";
import { loadClientInsights } from "../data/insights";
import { loadProducts } from "../data/inventory";
import { loadReport } from "../data/reports";
import { stockLevel } from "../inventory/stock";
import { createAdminClient } from "../supabase/admin";
import { addDays, todayIn, wallParts, zonedToUtc } from "../time/zone";

export async function loadDailyEvidence(ctx: Ctx) {
  const { business, supabase } = ctx;
  const now = new Date();
  const today = todayIn(business.timezone, now);
  const from = addDays(today, -28);
  const to = addDays(today, -1);
  const checkoutFrom = addDays(today, -7);
  const canCheckout = ctx.has("checkout") && ctx.can("checkout");
  const [report, staff, products, insights] = await Promise.all([
    loadReport(supabase, business, from, to),
    canCheckout ? calendarStaff(ctx) : Promise.resolve([]),
    ctx.has("inventory") && ctx.can("inventory.view") ? loadProducts(supabase, business.id) : null,
    ctx.can("clients.view_all") ? loadClientInsights(createAdminClient(), business, from, to, today) : null,
  ]);
  const visits = staff.length ? await supabase.from("appointments")
    .select("id,start_at,status", { count: "exact" })
    .eq("business_id", business.id)
    .in("staff_id", staff.map(({ id }) => id))
    .in("status", ["checked_in", "in_service"])
    .gte("start_at", zonedToUtc(checkoutFrom, 0, business.timezone).toISOString())
    .lte("end_at", now.toISOString())
    .order("end_at")
    .limit(8) : null;
  if (visits?.error) throw new Error("Could not load checkout evidence.");

  return {
    today,
    checkoutFrom,
    from,
    to,
    observedAt: now.toISOString(),
    checkoutCount: visits ? visits.count ?? 0 : canCheckout ? 0 : null,
    checkoutLinks: (visits?.data ?? []).map((visit) => ({
      id: visit.id as string,
      date: wallParts(new Date(visit.start_at), business.timezone).date,
      status: visit.status === "checked_in" ? "Checked in" : "In service",
    })),
    completedVisits: report.appointments.completed,
    rebookedVisits: report.clients.rebooked,
    serviceSalesCents: report.money.serviceSales,
    retention: insights ? {
      first: insights.segments.find((segment) => segment.key === "first_no_next")?.clients.filter((client) => client.canText).length ?? 0,
      lapsed: insights.segments.find((segment) => segment.key === "lapsed")?.clients.filter((client) => client.canText).length ?? 0,
    } : null,
    stock: products?.reduce((counts, product) => {
      const level = stockLevel(product);
      if (level === "low" || level === "out") counts[level]++;
      return counts;
    }, { low: 0, out: 0 }) ?? null,
  };
}

export function dailyFacts(evidence: Awaited<ReturnType<typeof loadDailyEvidence>>) {
  return {
    reportPeriod: { from: evidence.from, to: evidence.to },
    completedVisits: evidence.completedVisits,
    repeatBookingMetric: { rebookedVisits: evidence.rebookedVisits, definition: "Rebooked visits as calculated by Chairvana Reports. It does not establish client eligibility for outreach." },
    serviceSalesCents: evidence.serviceSalesCents,
    consentedFollowUpCounts: evidence.retention,
    directCosts: "Unavailable in this report. Do not estimate profitability.",
    pastScheduledEndStillCheckedInOrInService: evidence.checkoutCount,
    checkoutLookbackStart: evidence.checkoutFrom,
    currentRecordedStock: evidence.stock,
  };
}
