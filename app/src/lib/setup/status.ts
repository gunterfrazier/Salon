import "server-only";
import { rolloutFor } from "@/lib/rollout";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadOnboarding } from "./onboarding";

/** Unfinished setup for the owner to resume, or null (finished, never started, or setup paused). */
export async function setupStatus(businessId: string): Promise<{ seen: boolean; step: string } | null> {
  const db = createAdminClient();
  const ob = await loadOnboarding(db, businessId);
  if (!ob || ob.completedAt) return null;
  if (!(await rolloutFor("onboarding_wizard", businessId, db))) return null;
  return { seen: !!ob.draft.seen, step: ob.step };
}
