import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { freeSlug } from "../platform/salons";
import { locateAddress } from "../geo";
import { createAdminClient } from "../supabase/admin";
import { todayIn, zonedToUtc, addDays } from "../time/zone";

/** Settings a new location starts with, copied from the one it's added from. */
const COPY = [
  "timezone", "business_hours", "policy_settings", "booking_settings", "pricing_rules", "payment_methods", "holidays",
  "notification_settings", "role_permissions", "loyalty", "branding", "social", "stylist_pricing", "block_expired_license",
  "sick_settings", "walkin_settings", "team_settings", "policy_scope", "status",
] as const;

export interface LocationSummary {
  id: string;
  name: string;
  city: string | null;
  state: string | null;
  status: string;
  today: number;
  weekCents: number;
  team: number;
}

/** Salons this login owns (owner role, active). */
export async function ownedSalons(db: SupabaseClient, userId: string): Promise<{ id: string; name: string; group_id: string | null; kind: string }[]> {
  const { data } = await db.from("staff").select("business_id,businesses!business_id(id,name,group_id,kind)").eq("auth_user_id", userId).eq("role", "owner").eq("active", true).is("suspended_at", null);
  type Row = { businesses: { id: string; name: string; group_id: string | null; kind: string } | null };
  return ((data ?? []) as unknown as Row[]).map((r) => r.businesses!).filter((b) => b && b.kind === "salon");
}

/** The group a salon is in, with its locations (only those this login owns are managed here). */
export async function loadGroup(db: SupabaseClient, businessId: string): Promise<{ id: string; name: string; members: string[] } | null> {
  const { data: b } = await db.from("businesses").select("group_id").eq("id", businessId).single();
  if (!b?.group_id) return null;
  const [{ data: g }, { data: members }] = await Promise.all([
    db.from("salon_groups").select("id,name").eq("id", b.group_id).single(),
    db.from("businesses").select("id").eq("group_id", b.group_id).order("created_at"),
  ]);
  return g ? { id: g.id as string, name: g.name as string, members: (members ?? []).map((m) => m.id as string) } : null;
}

/** Today's appointments, this week's takings and team size, per location. */
export async function summarize(db: SupabaseClient, ids: string[]): Promise<LocationSummary[]> {
  if (!ids.length) return [];
  const { data: rows } = await db.from("businesses").select("id,name,city,state,status,timezone").in("id", ids);
  return Promise.all(
    (rows ?? []).map(async (b) => {
      const tz = b.timezone as string;
      const today = todayIn(tz);
      const dayStart = zonedToUtc(today, 0, tz).toISOString();
      const dayEnd = zonedToUtc(addDays(today, 1), 0, tz).toISOString();
      const weekStart = zonedToUtc(addDays(today, -6), 0, tz).toISOString();
      const [appts, pays, team] = await Promise.all([
        db.from("appointments").select("id", { count: "exact", head: true }).eq("business_id", b.id).gte("start_at", dayStart).lt("start_at", dayEnd).not("status", "in", "(cancelled)"),
        db.from("payments").select("amount_cents").eq("business_id", b.id).eq("status", "succeeded").gte("created_at", weekStart),
        db.from("staff").select("id", { count: "exact", head: true }).eq("business_id", b.id).eq("active", true).is("suspended_at", null),
      ]);
      return {
        id: b.id as string, name: b.name as string, city: b.city as string | null, state: b.state as string | null, status: b.status as string,
        today: appts.count ?? 0,
        weekCents: (pays.data ?? []).reduce((n, p) => n + (p.amount_cents as number), 0),
        team: team.count ?? 0,
      };
    }),
  ).then((list) => ids.map((id) => list.find((x) => x.id === id)!).filter(Boolean));
}

/** Make sure this salon is in a group (named after it), and return the group's id. */
export async function ensureGroup(db: SupabaseClient, businessId: string, userId: string, name?: string): Promise<string> {
  const { data: b } = await db.from("businesses").select("group_id,name").eq("id", businessId).single();
  if (b?.group_id) return b.group_id as string;
  const { data: g, error } = await db.from("salon_groups").insert({ name: (name ?? (b?.name as string) ?? "My salons").slice(0, 80), created_by: userId }).select("id").single();
  if (error) throw new Error(error.message);
  await db.from("businesses").update({ group_id: g.id }).eq("id", businessId);
  return g.id as string;
}

export interface NewLocation {
  name: string;
  street: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  phone: string | null;
}

/**
 * A new location: a separate salon in the same group, starting with this
 * salon's settings and service menu, and you as its owner. Its calendar, team,
 * clients and money start empty.
 */
export async function addLocation(from: string, user: { id: string; email: string; name: string; phone: string | null }, loc: NewLocation): Promise<{ id: string }> {
  const db = createAdminClient();
  const groupId = await ensureGroup(db, from, user.id);
  const { data: src, error: srcErr } = await db.from("businesses").select(COPY.join(",")).eq("id", from).single();
  if (srcErr || !src) throw new Error(srcErr?.message ?? "Salon not found");
  const point = loc.zip ? await locateAddress({ street: loc.street ?? "", city: loc.city ?? "", state: loc.state ?? "", zip: loc.zip }).catch(() => null) : null;
  const { data: biz, error } = await db
    .from("businesses")
    .insert({ ...(src as unknown as Record<string, unknown>), name: loc.name, slug: await freeSlug(db, loc.name, loc.city), kind: "salon", listed: true, group_id: groupId, street: loc.street, city: loc.city, state: loc.state, zip: loc.zip, phone: loc.phone, lat: point?.lat ?? null, lng: point?.lng ?? null })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  const id = biz.id as string;

  // The menu: groups, then services (keeping add-ons and consult links by their keys).
  const [{ data: cats }, { data: svcs }] = await Promise.all([
    db.from("service_categories").select("*").eq("business_id", from),
    db.from("services").select("*").eq("business_id", from).eq("archived", false),
  ]);
  const catMap = new Map<string, string>();
  for (const c of cats ?? []) {
    const { data: nc, error: cErr } = await db.from("service_categories").insert({ business_id: id, key: c.key, name: c.name, sort: c.sort }).select("id").single();
    if (cErr) throw new Error(cErr.message);
    catMap.set(c.id as string, nc.id as string);
  }
  const keyOf = new Map((svcs ?? []).map((s) => [s.id as string, s.key as string]));
  const strip = (s: Record<string, unknown>) => {
    const { id: _id, business_id: _b, category_id, requires_consult_service_id: _r, created_at: _c, ...rest } = s;
    void _id; void _b; void _r; void _c;
    return { ...rest, business_id: id, category_id: catMap.get(category_id as string) ?? null };
  };
  if (svcs?.length) {
    const { data: made, error: sErr } = await db.from("services").insert(svcs.map((s) => strip(s as Record<string, unknown>))).select("id,key");
    if (sErr) throw new Error(sErr.message);
    const byKey = new Map((made ?? []).map((m) => [m.key as string, m.id as string]));
    for (const s of svcs) {
      const need = s.requires_consult_service_id as string | null;
      if (!need) continue;
      const target = byKey.get(keyOf.get(need) ?? "");
      if (target) await db.from("services").update({ requires_consult_service_id: target }).eq("id", byKey.get(s.key as string)!);
    }
  }

  const { error: stErr } = await db.from("staff").insert({ business_id: id, auth_user_id: user.id, role: "owner", display_name: user.name, email: user.email.toLowerCase(), phone: user.phone, invited_at: new Date().toISOString(), bookable: false });
  if (stErr) throw new Error(stErr.message);
  return { id };
}
