import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";

export type RolloutKey = "onboarding_wizard" | "guest_booking_layout";
export type RolloutMode = "off" | "pilot" | "all";
export interface Rollout {
  key: RolloutKey;
  mode: RolloutMode;
  pilot: string[];
  newSalons: boolean;
}

const DEFAULTS: Record<RolloutKey, Rollout> = {
  onboarding_wizard: { key: "onboarding_wizard", mode: "pilot", pilot: [], newSalons: false },
  guest_booking_layout: { key: "guest_booking_layout", mode: "pilot", pilot: [], newSalons: false },
};

/** Whether a salon gets this experience. */
export const rolloutOn = (r: Rollout, businessId: string) => r.mode === "all" || (r.mode === "pilot" && r.pilot.includes(businessId));

export async function loadRollout(key: RolloutKey, db: SupabaseClient = createAdminClient()): Promise<Rollout> {
  const { data } = await db.from("platform_rollout").select("mode,pilot_business_ids,new_salons").eq("key", key).maybeSingle();
  if (!data) return DEFAULTS[key];
  return { key, mode: data.mode as RolloutMode, pilot: (data.pilot_business_ids as string[] | null) ?? [], newSalons: !!data.new_salons };
}

export async function loadRollouts(db: SupabaseClient = createAdminClient()): Promise<Record<RolloutKey, Rollout>> {
  const [a, b] = await Promise.all([loadRollout("onboarding_wizard", db), loadRollout("guest_booking_layout", db)]);
  return { onboarding_wizard: a, guest_booking_layout: b };
}

/** Is this salon in the experience? */
export async function rolloutFor(key: RolloutKey, businessId: string, db: SupabaseClient = createAdminClient()): Promise<boolean> {
  return rolloutOn(await loadRollout(key, db), businessId);
}

/** A newly created salon joins pilots that take new salons. */
export async function enrollNewSalon(db: SupabaseClient, businessId: string): Promise<RolloutKey[]> {
  const all = await loadRollouts(db);
  const joined: RolloutKey[] = [];
  for (const r of Object.values(all)) {
    if (r.mode === "all") joined.push(r.key);
    else if (r.mode === "pilot" && r.newSalons) {
      await db.from("platform_rollout").upsert({ key: r.key, mode: r.mode, new_salons: r.newSalons, pilot_business_ids: [...new Set([...r.pilot, businessId])], updated_at: new Date().toISOString() });
      joined.push(r.key);
    }
  }
  return joined;
}
