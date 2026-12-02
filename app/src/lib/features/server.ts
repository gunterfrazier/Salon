import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveFeatures, type Feature } from "./catalog";

/** A salon's features, for pages with no signed-in staff (public booking, the shop, kiosks, TVs). */
export async function featuresOf(businessId: string, db: SupabaseClient = createAdminClient()): Promise<Set<Feature>> {
  const { data: b } = await db.from("businesses").select("features,group_id").eq("id", businessId).maybeSingle();
  if (!b) return resolveFeatures(null, null);
  let defaults: unknown = null;
  if (b.group_id) {
    const { data: g } = await db.from("salon_groups").select("feature_defaults").eq("id", b.group_id).maybeSingle();
    defaults = g?.feature_defaults ?? null;
  }
  return resolveFeatures(defaults, b.features);
}
