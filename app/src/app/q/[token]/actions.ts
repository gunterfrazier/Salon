"use server";

import { cleanAnswers, missingRequired, splitAnswers, type Question } from "@/lib/surveys/questions";
import { createAdminClient } from "@/lib/supabase/admin";

type Result = { ok: true } | { ok: false; error: string };
const TOKEN = /^[0-9a-f]{64}$/;

async function open(token: unknown) {
  if (typeof token !== "string" || !TOKEN.test(token)) return null;
  const db = createAdminClient();
  const { data } = await db.from("survey_responses").select("id,business_id,status,questions,answers,expires_at").eq("token", token).maybeSingle();
  return data ? { db, r: data } : null;
}

/** Answers so far, kept as the client moves through the sections. */
export async function saveProgress(token: string, answers: unknown): Promise<Result> {
  const o = await open(token);
  if (!o) return { ok: false, error: "This survey link isn't valid." };
  const { db, r } = o;
  if (r.status === "completed") return { ok: false, error: "You've already finished this survey. Thank you!" };
  if (new Date(r.expires_at) < new Date()) return { ok: false, error: "This survey has closed." };
  const qs = r.questions as Question[];
  const { salon } = splitAnswers(cleanAnswers(qs, answers));
  await db.from("survey_responses").update({ answers: salon, status: "started" }).eq("id", r.id).neq("status", "completed");
  return { ok: true };
}

/** The finished survey. App answers go to Chairvana; the rest to the salon. */
export async function submitSurvey(token: string, answers: unknown): Promise<Result> {
  const o = await open(token);
  if (!o) return { ok: false, error: "This survey link isn't valid." };
  const { db, r } = o;
  if (r.status === "completed") return { ok: false, error: "You've already finished this survey. Thank you!" };
  if (new Date(r.expires_at) < new Date()) return { ok: false, error: "This survey has closed." };
  const qs = r.questions as Question[];
  const all = cleanAnswers(qs, answers);
  const missing = missingRequired(qs, all);
  if (missing.length) return { ok: false, error: "Please answer the questions marked required." };
  const { salon, app } = splitAnswers(all);
  const num = (k: string) => (typeof salon[k] === "number" ? (salon[k] as number) : null);
  const now = new Date().toISOString();
  const { data: done } = await db
    .from("survey_responses")
    .update({ answers: salon, status: "completed", completed_at: now, salon_score: num("s_overall"), stylist_score: num("t_overall"), nps: num("o_nps"), contact_ok: typeof salon.o_contact === "boolean" ? salon.o_contact : null })
    .eq("id", r.id)
    .neq("status", "completed")
    .select("id");
  if (!done?.length) return { ok: false, error: "You've already finished this survey. Thank you!" };
  if (Object.keys(app).length) await db.from("app_feedback").insert({ business_id: r.business_id, response_id: r.id, answers: app });
  return { ok: true };
}
