import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { featuresForProfile, type SetupProfile } from "@/lib/features/catalog";
import { cleanDraft, resumeStep, type SetupDraft, type StepKey } from "./steps";

/** Bump when the wizard changes shape, so old drafts can be told apart. */
export const ONBOARDING_VERSION = 1;

export interface Onboarding {
  step: StepKey;
  draft: SetupDraft;
  invited: string[];
  completedAt: string | null;
  launchedAt: string | null;
}

export async function loadOnboarding(db: SupabaseClient, businessId: string): Promise<Onboarding | null> {
  const { data } = await db.from("salon_onboarding").select("step,data,invited,completed_at,launched_at").eq("business_id", businessId).maybeSingle();
  if (!data) return null;
  const draft = cleanDraft(data.data);
  return {
    step: resumeStep(draft, data.step),
    draft,
    invited: Array.isArray(data.invited) ? (data.invited as unknown[]).filter((x): x is string => typeof x === "string") : [],
    completedAt: (data.completed_at as string | null) ?? null,
    launchedAt: (data.launched_at as string | null) ?? null,
  };
}

/** Start setup for a salon (once; a second call changes nothing). */
export async function ensureOnboarding(db: SupabaseClient, businessId: string, opts: { newSalon?: boolean; userId?: string | null } = {}): Promise<Onboarding> {
  await db.from("salon_onboarding").upsert(
    { business_id: businessId, version: ONBOARDING_VERSION, step: "type", data: opts.newSalon ? { newSalon: true } : {}, updated_by: opts.userId ?? null },
    { onConflict: "business_id", ignoreDuplicates: true },
  );
  return (await loadOnboarding(db, businessId))!;
}

export async function saveOnboarding(db: SupabaseClient, businessId: string, patch: { step?: StepKey; draft?: SetupDraft; invited?: string[]; completed?: boolean; launched?: boolean }, userId: string | null): Promise<void> {
  const now = new Date().toISOString();
  const row: Record<string, unknown> = { updated_at: now, updated_by: userId };
  if (patch.step) row.step = patch.step;
  if (patch.draft) row.data = patch.draft;
  if (patch.invited) row.invited = [...new Set(patch.invited)];
  if (patch.completed) row.completed_at = now;
  if (patch.launched) row.launched_at = now;
  const { error } = await db.from("salon_onboarding").update(row).eq("business_id", businessId);
  if (error) throw new Error(error.message);
}

/** One step in the setup funnel, for the pilot's completion and drop-off numbers. */
export async function logSetupEvent(db: SupabaseClient, businessId: string, event: string, step?: StepKey | null): Promise<void> {
  await db.from("onboarding_events").insert({ business_id: businessId, event: event.slice(0, 40), step: step ?? null });
}

/**
 * A brand-new salon in the setup pilot: a starting workspace for its kind, with
 * public booking held until the owner publishes it from setup.
 */
export async function startNewSalon(db: SupabaseClient, businessId: string, kind: "salon" | "solo"): Promise<void> {
  const profile: SetupProfile = kind === "solo" ? "solo" : "team";
  const features = { ...featuresForProfile(profile), online_booking: false };
  await db.from("businesses").update({ setup_profile: profile, features }).eq("id", businessId);
  await ensureOnboarding(db, businessId, { newSalon: true });
  await logSetupEvent(db, businessId, "created");
}
