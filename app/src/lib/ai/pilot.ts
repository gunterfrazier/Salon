import "server-only";
import type { Ctx } from "../context";
import { createAdminClient } from "../supabase/admin";

export async function pilotEnabled(businessId: string) {
  const { data, error } = await createAdminClient().from("ai_pilot_settings")
    .select("enabled").eq("business_id", businessId).maybeSingle();
  if (error) throw new Error("Could not load AI settings.");
  return data?.enabled === true;
}

export async function draftActivity(ctx: Ctx) {
  const { data, error } = await createAdminClient().from("ai_draft_runs")
    .select("id,task,outcome,review,created_at").eq("business_id", ctx.business.id)
    .order("created_at", { ascending: false }).limit(12);
  if (error) throw new Error("Could not load draft activity.");
  return data ?? [];
}
