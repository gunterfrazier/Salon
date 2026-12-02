import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { depositMethods, mergeMethods, type StoredMethods } from "@/lib/payments/settings";
import { onlineBookable, STAFF_COLS, toStylists, type StaffRow } from "@/lib/staff/stylists";
import { cleanWalkinSettings } from "@/lib/walkins/engine";
import type { SetupFacts } from "./readiness";

/** What a salon has set up, for readiness checks in setup and Settings → Features. */
export async function setupFacts(db: SupabaseClient, businessId: string): Promise<SetupFacts> {
  const [{ data: b }, { count: services }, { data: staff }] = await Promise.all([
    db.from("businesses").select("business_hours,payment_methods,walkin_settings").eq("id", businessId).single(),
    db.from("services").select("id", { count: "exact", head: true }).eq("business_id", businessId).eq("archived", false).eq("bookable_online", true).eq("is_add_on", false),
    db.from("staff").select(STAFF_COLS).eq("business_id", businessId),
  ]);
  const hours = (b?.business_hours ?? {}) as Record<string, unknown>;
  return {
    bookableServices: services ?? 0,
    providers: onlineBookable(toStylists((staff ?? []) as unknown as StaffRow[])).length,
    hasHours: Object.values(hours).some((v) => Array.isArray(v) && v.length === 2),
    depositMethods: depositMethods(mergeMethods(b?.payment_methods as StoredMethods)).length,
    walkinsOnly: cleanWalkinSettings(b?.walkin_settings).mode === "only",
  };
}
