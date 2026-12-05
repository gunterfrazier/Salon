"use server";

import { revalidatePath } from "next/cache";
import { getContext } from "@/lib/context";
import { sendSurveyNow } from "@/lib/notify/events";
import { rewardLine, surveyForVisit } from "@/lib/surveys/server";
import { checkSurveySettings } from "@/lib/surveys/settings";
import { createAdminClient } from "@/lib/supabase/admin";

export async function saveSurveySettings(input: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  const ctx = await getContext();
  if (!ctx.can("settings.messages")) return { ok: false, error: "You don't have permission to change surveys." };
  const c = checkSurveySettings(input);
  if (!c.ok) return c;
  const { error } = await ctx.supabase.from("businesses").update({ survey_settings: c.value }).eq("id", ctx.business.id);
  if (error) return { ok: false, error: "Couldn't save. Try again." };
  revalidatePath("/app/settings/surveys");
  return { ok: true };
}

const siteUrl = () => process.env.SITE_URL ?? "https://chairvana.app";

/** The survey link for a finished visit, for the front desk to share (link, QR or a text). */
export async function shareSurvey(appointmentId: string): Promise<{ ok: true; url: string; status: string; reachable: boolean } | { ok: false; error: string }> {
  const ctx = await getContext();
  if (!ctx.can("checkout") && !ctx.can("booking.manage")) return { ok: false, error: "You don't have permission to share surveys." };
  const db = createAdminClient();
  const s = await surveyForVisit(db, ctx.business.id, appointmentId, "manual");
  if (!s) return { ok: false, error: "Surveys are for checked-out visits with a client on file." };
  if (!s.settings.enabled) return { ok: false, error: "Surveys are off. Turn them on in Settings → Surveys." };
  const { data: r } = await db.from("survey_responses").select("status,clients(phone,email,sms_opt_in)").eq("token", s.token).single();
  const c = r?.clients as unknown as { phone: string | null; email: string | null; sms_opt_in: boolean } | null;
  return { ok: true, url: `${siteUrl()}/q/${s.token}`, status: (r?.status as string) ?? "sent", reachable: !!(c?.email || (c?.phone && c.sms_opt_in)) };
}

export async function textSurvey(appointmentId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const ctx = await getContext();
  if (!ctx.can("checkout") && !ctx.can("booking.manage")) return { ok: false, error: "You don't have permission to share surveys." };
  const db = createAdminClient();
  const s = await surveyForVisit(db, ctx.business.id, appointmentId, "manual");
  if (!s || !s.settings.enabled) return { ok: false, error: "Surveys are off." };
  const r = await sendSurveyNow(ctx.business.id, appointmentId, s.token, s.settings.channels, await rewardLine(db, s.settings));
  return r.sent ? { ok: true } : { ok: false, error: r.why ?? "Couldn't send it." };
}
