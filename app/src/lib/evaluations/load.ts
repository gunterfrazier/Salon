import "server-only";
import type { Ctx } from "../context";
import { loadReport } from "../data/reports";
import { summarizeCosts, visitCost } from "../metrics/costs";
import { loadCostData, loadVisits } from "../metrics/load";
import { summarizeTimes, visitTimes } from "../metrics/visit-times";
import { metricValues, salonAverage, type Results } from "./values";

/** A stylist's numbers for the period, with the salon's per-stylist average. */
export async function evaluationResults(ctx: Ctx, staffId: string, from: string, to: string): Promise<Results> {
  const here = { id: ctx.business.id, name: ctx.business.name, timezone: ctx.business.timezone };
  const [mineR, salonR, visits] = await Promise.all([
    loadReport(ctx.supabase, ctx.business, from, to, staffId),
    loadReport(ctx.supabase, ctx.business, from, to),
    loadVisits(ctx, [here], from, to),
  ]);
  const cd = await loadCostData(ctx, [here], visits.rows.map((v) => v.id));
  const cost = (v: (typeof visits.rows)[number]) => {
    const t = visitTimes(v);
    return visitCost({
      revenueCents: Math.max(0, cd.paid.get(v.id) ?? (v.quotedCents || v.listCents)),
      minutes: t.chair ?? t.booked,
      pay: cd.pay.get(v.staffId) ?? null,
      loggedMaterialsCents: cd.materials.has(v.id) ? cd.materials.get(v.id)! : null,
      standardMaterialsCents: v.serviceIds.reduce((a, id) => a + (cd.standard.get(id) ?? 0), 0),
    });
  };
  const mineRows = visits.rows.filter((v) => v.staffId === staffId);
  const stylists = new Set(visits.rows.map((v) => v.staffId)).size;
  return {
    mine: metricValues(mineR, summarizeTimes(mineRows), summarizeCosts(mineRows.map(cost))),
    salon: salonAverage(metricValues(salonR, summarizeTimes(visits.rows), summarizeCosts(visits.rows.map(cost))), stylists),
    stylists,
    at: new Date().toISOString(),
  };
}
