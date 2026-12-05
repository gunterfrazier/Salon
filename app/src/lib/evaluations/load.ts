import "server-only";
import type { Ctx } from "../context";
import { loadReport } from "../data/reports";
import { summarizeCosts, visitCost } from "../metrics/costs";
import { loadCostData, loadVisits } from "../metrics/load";
import { summarizeTimes, visitTimes } from "../metrics/visit-times";
import type { Answers, Question } from "../surveys/questions";
import { headline, questionStats, type Resp } from "../surveys/summary";
import { addDays } from "../time/zone";
import { metricValues, salonAverage, type Results, type SurveyNumbers } from "./values";

const nums = (rs: Resp[]): SurveyNumbers => {
  const h = headline(rs, 0);
  return { count: rs.length, score: h.stylist, again: h.again };
};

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
  // Client surveys finished in the period (stylist section only).
  const { data: sv } = await ctx.supabase.from("survey_responses").select("staff_id,answers,questions,stylist_score")
    .eq("business_id", ctx.business.id).eq("status", "completed")
    .gte("completed_at", `${from}T00:00:00Z`).lt("completed_at", `${addDays(to, 1)}T12:00:00Z`).limit(5000);
  const toResp = (r: { answers: unknown; questions: unknown; stylist_score: number | null }): Resp => ({ answers: r.answers as Answers, questions: r.questions as Question[], stylistScore: r.stylist_score });
  const allSv = (sv ?? []).map((r) => ({ staff: r.staff_id as string | null, r: toResp(r) }));
  const mineSv = allSv.filter((x) => x.staff === staffId).map((x) => x.r);
  const comments = mineSv.flatMap((r) => r.questions.filter((q) => q.section === "stylist" && q.type === "text").map((q) => r.answers[q.key])).filter((v): v is string => typeof v === "string").slice(0, 30);
  const stylists = new Set(visits.rows.map((v) => v.staffId)).size;
  return {
    mine: metricValues(mineR, summarizeTimes(mineRows), summarizeCosts(mineRows.map(cost)), nums(mineSv)),
    salon: salonAverage(metricValues(salonR, summarizeTimes(visits.rows), summarizeCosts(visits.rows.map(cost)), nums(allSv.map((x) => x.r))), stylists),
    stylists,
    at: new Date().toISOString(),
    feedback: { stats: questionStats(mineSv, {}, ["stylist"]).filter((x) => x.type !== "text"), comments },
  };
}
