import type { SupabaseClient } from "@supabase/supabase-js";
import { SLIDES, type Slide } from "./slides";

/** A team member who gets their own station: active, takes appointments, not suspended. */
export interface StationOwner {
  id: string;
  display_name: string;
  active: boolean;
  bookable: boolean;
  suspended_at: string | null;
}

export const takesClients = (s: StationOwner) => s.active && s.bookable && !s.suspended_at;

/** "Karissa's station" (first name; whole name if it's one word). */
export function stationName(displayName: string): string {
  const first = displayName.trim().split(/\s+/)[0] || "Stylist";
  return `${first}${first.endsWith("s") ? "'" : "'s"} station`.slice(0, 60);
}

/** A station's playlist: today's clients and the week's open time, only theirs. */
export function stationPlaylist(staffId: string): Slide[] {
  return (["today", "week"] as const).map((type, i) => ({ id: `st${type}${i}`, type, seconds: SLIDES[type].seconds, staffId }));
}

/**
 * Give every team member who takes clients a station, so each one is easy to
 * tell apart. New stations start on; stations already there keep their
 * on/off setting, name and playlist.
 */
export async function ensureStations(db: SupabaseClient, businessId: string): Promise<number> {
  const [{ data: staff }, { data: have }] = await Promise.all([
    db.from("staff").select("id,display_name,active,bookable,suspended_at").eq("business_id", businessId),
    db.from("screens").select("staff_id").eq("business_id", businessId).not("staff_id", "is", null),
  ]);
  const taken = new Set((have ?? []).map((r) => r.staff_id as string));
  const missing = ((staff ?? []) as StationOwner[]).filter((s) => takesClients(s) && !taken.has(s.id));
  if (!missing.length) return 0;
  const { error } = await db.from("screens").insert(
    missing.map((s) => ({
      business_id: businessId,
      staff_id: s.id,
      name: stationName(s.display_name),
      audience: "staff",
      enabled: true,
      playlist: stationPlaylist(s.id),
      settings: { touch: true, header: true },
    })),
  );
  // Two people opening Screens at once: the second insert hits the one-per-person rule; that's fine.
  return error ? 0 : missing.length;
}
