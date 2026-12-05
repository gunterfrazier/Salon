import "server-only";
import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { reviewTokenFor } from "../reviews/server";
import { surveyFor, type Question } from "./questions";
import { rewardText, shouldSend, surveySettings, type SurveySettings } from "./settings";

const DAY = 86_400_000;

export async function loadSurveySettings(db: SupabaseClient, businessId: string): Promise<SurveySettings> {
  const { data } = await db.from("businesses").select("survey_settings").eq("id", businessId).single();
  return surveySettings(data?.survey_settings);
}

/** The thank-you reward ("10% off your next visit"), or "" when there's none. */
export async function rewardLabel(db: SupabaseClient, s: SurveySettings): Promise<string> {
  if (!s.reward.enabled) return "";
  const [svc, prod] = await Promise.all([
    s.reward.serviceId ? db.from("services").select("name").eq("id", s.reward.serviceId).maybeSingle() : Promise.resolve({ data: null }),
    s.reward.productId ? db.from("products").select("name").eq("id", s.reward.productId).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  return rewardText(s.reward, { service: svc.data?.name as string | undefined, product: prod.data?.name as string | undefined });
}

/** The reward as a sentence for the survey text ("Finish it and get 10% off your next visit."). */
export async function rewardLine(db: SupabaseClient, s: SurveySettings): Promise<string> {
  const t = await rewardLabel(db, s);
  return t ? `Finish it and get ${t}.` : "";
}

interface Visit {
  id: string;
  business_id: string;
  client_id: string | null;
  staff_id: string | null;
  quiet: boolean;
  start_at: string;
  status: string;
}

/**
 * The survey for one visit: made once (the link is the same however often it's
 * shared). "auto" applies the salon's rules and returns null when this visit
 * shouldn't get one; "manual" (the front desk) always makes it.
 */
export async function surveyForVisit(db: SupabaseClient, businessId: string, appointmentId: string, source: "auto" | "manual", now = new Date()): Promise<{ token: string; created: boolean; settings: SurveySettings } | null> {
  const s = await loadSurveySettings(db, businessId);
  const { data: existing } = await db.from("survey_responses").select("token").eq("appointment_id", appointmentId).maybeSingle();
  if (existing) return source === "manual" ? { token: existing.token as string, created: false, settings: s } : null;
  if (source === "auto" && !s.enabled) return null;

  const { data: a } = await db
    .from("appointments")
    .select("id,business_id,client_id,staff_id,quiet,start_at,status,clients(first_name,last_name,phone,email,sms_opt_in,quiet,prior_visit_count),staff(display_name),appointment_services(sort,service_id,services(name))")
    .eq("id", appointmentId)
    .eq("business_id", businessId)
    .maybeSingle();
  if (!a || a.status !== "completed" || !a.client_id) return null;
  const v = a as unknown as Visit & {
    clients: { first_name: string; last_name: string | null; phone: string | null; email: string | null; sms_opt_in: boolean; quiet: boolean; prior_visit_count: number | null } | null;
    staff: { display_name: string } | null;
    appointment_services: { sort: number; service_id: string; services: { name: string } | null }[];
  };
  const lines = [...(v.appointment_services ?? [])].sort((x, y) => x.sort - y.sort);
  const services = lines.map((l) => l.services?.name ?? "service");

  if (source === "auto") {
    const c = v.clients;
    const [{ count: done }, { count: future }, { data: last }] = await Promise.all([
      db.from("appointments").select("id", { count: "exact", head: true }).eq("business_id", businessId).eq("client_id", v.client_id).eq("status", "completed"),
      db.from("appointments").select("id", { count: "exact", head: true }).eq("business_id", businessId).eq("client_id", v.client_id).in("status", ["pending", "booked", "confirmed"]).gt("start_at", now.toISOString()),
      db.from("survey_responses").select("sent_at").eq("business_id", businessId).eq("client_id", v.client_id).order("sent_at", { ascending: false }).limit(1).maybeSingle(),
    ]);
    const reachable = s.channels.some((ch) => (ch === "sms" ? !!c?.phone && !!c?.sms_opt_in : !!c?.email));
    const ok = shouldSend(s, {
      serviceIds: lines.map((l) => l.service_id),
      newClient: (done ?? 0) <= 1 && !(c?.prior_visit_count ?? 0),
      rebooked: (future ?? 0) > 0,
      daysSinceLast: last ? Math.floor((now.getTime() - new Date(last.sent_at as string).getTime()) / DAY) : null,
      reachable,
    });
    if (!ok) return null;
  }

  const { data: biz } = await db.from("businesses").select("name").eq("id", businessId).single();
  const questions: Question[] = surveyFor(s.questions, { quiet: !!v.quiet || !!v.clients?.quiet });
  // A review link for the thank-you page (a separate, optional step; never tied to the reward).
  const reviewToken = await reviewTokenFor(db, { id: v.id, business_id: businessId, client_id: v.client_id!, staff_id: v.staff_id }, services).catch(() => null);
  const vars = {
    salon: (biz?.name as string) ?? "",
    stylist: v.staff?.display_name?.split(" ")[0] ?? "",
    services: services.join(", "),
    firstName: v.clients?.first_name ?? "",
    welcome: s.questions.welcome,
    reward: await rewardLabel(db, s),
    // What was promised, so the reward given matches even if the salon changes it later.
    rewardConfig: s.reward.enabled ? s.reward : null,
    reviewToken,
  };
  const token = randomBytes(32).toString("hex");
  const { error } = await db.from("survey_responses").insert({
    business_id: businessId,
    appointment_id: v.id,
    client_id: v.client_id,
    staff_id: v.staff_id,
    token,
    source,
    questions,
    vars,
    sent_at: now.toISOString(),
    expires_at: new Date(now.getTime() + s.expireDays * DAY).toISOString(),
  });
  if (error) {
    // Made at the same moment elsewhere: use that one.
    const { data: again } = await db.from("survey_responses").select("token").eq("appointment_id", v.id).maybeSingle();
    return again && source === "manual" ? { token: again.token as string, created: false, settings: s } : null;
  }
  return { token, created: true, settings: s };
}
