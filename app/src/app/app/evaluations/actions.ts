"use server";

import { revalidatePath } from "next/cache";
import { getContext, type Ctx } from "@/lib/context";
import { cleanEvaluation, cleanTemplate, readyToSign, type EvaluationInput, type TemplateInput } from "@/lib/evaluations/catalog";
import { evaluationResults } from "@/lib/evaluations/load";
import { managesTeam } from "@/lib/evaluations/access";
import { isDateStr } from "@/lib/time/zone";

type Result = { ok: true } | { ok: false; error: string };
const NOT_MANAGER = { ok: false as const, error: "Only the owner or a manager can do this." };


function done(id?: string) {
  revalidatePath("/app/evaluations");
  if (id) revalidatePath(`/app/evaluations/${id}`);
}

export async function saveTemplate(id: string | null, input: Partial<TemplateInput>): Promise<Result & { id?: string }> {
  const ctx = await getContext();
  if (!managesTeam(ctx.staff.role)) return NOT_MANAGER;
  const c = cleanTemplate(input);
  if (!c.ok) return c;
  const row = { name: c.value.name, kind: c.value.kind, period_days: c.value.periodDays, compare: c.value.compare, metrics: c.value.metrics, ratings: c.value.ratings, merit: c.value.merit, updated_at: new Date().toISOString() };
  const q = id
    ? ctx.supabase.from("eval_templates").update(row).eq("id", id).eq("business_id", ctx.business.id).select("id").single()
    : ctx.supabase.from("eval_templates").insert({ ...row, business_id: ctx.business.id }).select("id").single();
  const { data, error } = await q;
  if (error || !data) return { ok: false, error: "Couldn't save the template. Try again." };
  revalidatePath("/app/evaluations/templates");
  return { ok: true, id: data.id as string };
}

export async function archiveTemplate(id: string): Promise<Result> {
  const ctx = await getContext();
  if (!managesTeam(ctx.staff.role)) return NOT_MANAGER;
  const { error } = await ctx.supabase.from("eval_templates").update({ archived: true }).eq("id", id).eq("business_id", ctx.business.id);
  if (error) return { ok: false, error: "Couldn't remove it. Try again." };
  revalidatePath("/app/evaluations/templates");
  return { ok: true };
}

/** Starts a draft from a template for one team member and period. */
export async function startEvaluation(input: { staffId: string; templateId: string; from: string; to: string }): Promise<Result & { id?: string }> {
  const ctx = await getContext();
  if (!managesTeam(ctx.staff.role)) return NOT_MANAGER;
  if (input.staffId === ctx.staff.id) return { ok: false, error: "You can't evaluate yourself. Ask the owner." };
  if (!isDateStr(input.from) || !isDateStr(input.to) || input.from > input.to) return { ok: false, error: "Pick the review period." };
  const [{ data: who }, { data: t }] = await Promise.all([
    ctx.supabase.from("staff").select("id,display_name").eq("id", input.staffId).eq("business_id", ctx.business.id).maybeSingle(),
    ctx.supabase.from("eval_templates").select("*").eq("id", input.templateId).eq("business_id", ctx.business.id).maybeSingle(),
  ]);
  if (!who) return { ok: false, error: "Pick a team member." };
  if (!t) return { ok: false, error: "Pick a template." };
  const ratings = ((t.ratings as { label: string; help: string }[]) ?? []).map((r) => ({ ...r, score: null, note: "" }));
  const { data, error } = await ctx.supabase.from("evaluations").insert({
    business_id: ctx.business.id,
    staff_id: who.id,
    template_id: t.id,
    kind: t.kind,
    title: `${t.name}: ${who.display_name}`.slice(0, 120),
    period_from: input.from,
    period_to: input.to,
    compare: t.compare,
    metrics: t.metrics,
    ratings,
    merit: t.merit,
    created_by: ctx.staff.id,
  }).select("id").single();
  if (error || !data) return { ok: false, error: "Couldn't start the evaluation. Try again." };
  done();
  return { ok: true, id: data.id as string };
}

async function draftFor(ctx: Ctx, id: string) {
  const { data } = await ctx.supabase.from("evaluations").select("id,staff_id,status,merit,ratings").eq("id", id).eq("business_id", ctx.business.id).maybeSingle();
  return data;
}

export async function saveEvaluation(id: string, input: Partial<EvaluationInput>): Promise<Result> {
  const ctx = await getContext();
  if (!managesTeam(ctx.staff.role)) return NOT_MANAGER;
  const e = await draftFor(ctx, id);
  if (!e) return { ok: false, error: "That evaluation is gone." };
  if (e.status !== "draft") return { ok: false, error: "It's already signed. Reopen it to make changes." };
  const c = cleanEvaluation(input, e.merit as boolean);
  if (!c.ok) return c;
  const { error } = await ctx.supabase.from("evaluations").update({ ...c.value, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) return { ok: false, error: "Couldn't save. Try again." };
  done(id);
  return { ok: true };
}

/** The manager signs: the numbers are kept as they stand, and the stylist can see and sign it. */
export async function signAsManager(id: string, input: Partial<EvaluationInput>): Promise<Result> {
  const saved = await saveEvaluation(id, input);
  if (!saved.ok) return saved;
  const ctx = await getContext();
  const { data: e } = await ctx.supabase.from("evaluations").select("staff_id,period_from,period_to,ratings").eq("id", id).single();
  if (!e) return { ok: false, error: "That evaluation is gone." };
  const missing = readyToSign((e.ratings as { label: string; score: number | null }[]) ?? []);
  if (missing) return { ok: false, error: missing };
  const results = await evaluationResults(ctx, e.staff_id as string, e.period_from as string, e.period_to as string);
  const now = new Date().toISOString();
  const { error } = await ctx.supabase.from("evaluations").update({ results, status: "shared", manager_signed_by: ctx.staff.id, manager_signed_at: now, updated_at: now }).eq("id", id).eq("status", "draft");
  if (error) return { ok: false, error: "Couldn't sign. Try again." };
  done(id);
  return { ok: true };
}

/** Back to a draft, before the stylist has signed. */
export async function reopenEvaluation(id: string): Promise<Result> {
  const ctx = await getContext();
  if (!managesTeam(ctx.staff.role)) return NOT_MANAGER;
  const { data, error } = await ctx.supabase.from("evaluations")
    .update({ status: "draft", results: null, manager_signed_by: null, manager_signed_at: null, updated_at: new Date().toISOString() })
    .eq("id", id).eq("business_id", ctx.business.id).eq("status", "shared").select("id");
  if (error || !data?.length) return { ok: false, error: "Only an evaluation the team member hasn't signed can be reopened." };
  done(id);
  return { ok: true };
}

export async function deleteEvaluation(id: string): Promise<Result> {
  const ctx = await getContext();
  if (!managesTeam(ctx.staff.role)) return NOT_MANAGER;
  const { data, error } = await ctx.supabase.from("evaluations").delete().eq("id", id).eq("business_id", ctx.business.id).eq("status", "draft").select("id");
  if (error || !data?.length) return { ok: false, error: "Only drafts can be deleted." };
  done();
  return { ok: true };
}

/** The team member signs their own evaluation, with an optional comment. */
export async function signAsStylist(id: string, comment: string): Promise<Result> {
  const ctx = await getContext();
  const { data, error } = await ctx.supabase.rpc("sign_evaluation", { p_id: id, p_comment: comment.trim().slice(0, 2000) });
  if (error || data !== true) return { ok: false, error: "Couldn't sign it. It may already be signed." };
  done(id);
  return { ok: true };
}
