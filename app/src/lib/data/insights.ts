import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { BuilderVisit } from "../reports/builder";
import { buildInsights, type ClientInfo, type VisitRow } from "../reports/insights";
import { addDays, todayIn, wallParts, zonedToUtc } from "../time/zone";
import { all } from "./reports";

type Row = {
  id: string; client_id: string; start_at: string;
  staff: { display_name: string } | null;
  appointment_services: { price_quoted_cents: number; services: { name: string; service_categories: { name: string } | null } | null }[];
};

/** Completed visits with their service lines and stylist, optionally between two salon dates. */
export async function completedVisits(db: SupabaseClient, b: { id: string; timezone: string }, from?: string, to?: string): Promise<BuilderVisit[]> {
  const rows = await all<Row>(() => {
    let q = db.from("appointments")
      .select("id,client_id,start_at,staff:staff_id(display_name),appointment_services(price_quoted_cents,services(name,service_categories(name)))")
      .eq("business_id", b.id).eq("status", "completed");
    if (from) q = q.gte("start_at", zonedToUtc(from, 0, b.timezone).toISOString());
    if (to) q = q.lt("start_at", zonedToUtc(addDays(to, 1), 0, b.timezone).toISOString());
    return q.order("start_at").order("id");
  });
  return rows.map((r) => ({
    id: r.id, start: new Date(r.start_at), stylist: r.staff?.display_name ?? "Former team member",
    lines: (r.appointment_services ?? []).map((l) => ({ name: l.services?.name ?? "Service", category: l.services?.service_categories?.name ?? "Other", cents: l.price_quoted_cents })),
    clientId: r.client_id,
  } as BuilderVisit & { clientId: string }));
}

/** Every completed visit as one row per client and salon date, for client insights. */
export async function visitRows(db: SupabaseClient, b: { id: string; timezone: string }): Promise<VisitRow[]> {
  const visits = (await completedVisits(db, b)) as (BuilderVisit & { clientId: string })[];
  return visits.map((v) => ({ clientId: v.clientId, date: wallParts(v.start, b.timezone).date, cents: v.lines.reduce((n, l) => n + l.cents, 0) }));
}

/** Names, consent and next booking for the clients in follow-up lists. */
export async function clientInfo(db: SupabaseClient, b: { id: string; timezone: string }, ids: string[]): Promise<Map<string, ClientInfo>> {
  const out = new Map<string, ClientInfo>();
  const now = zonedToUtc(todayIn(b.timezone), 0, b.timezone).toISOString();
  for (let i = 0; i < ids.length; i += 200) {
    const part = ids.slice(i, i + 200);
    const [{ data: cs, error: clientsError }, { data: next, error: nextError }] = await Promise.all([
      db.from("clients").select("id,first_name,last_name,phone,email,sms_opt_in,sms_stopped_at").eq("business_id", b.id).in("id", part),
      db.from("appointments").select("client_id,start_at").eq("business_id", b.id).in("client_id", part).in("status", ["pending", "booked", "confirmed"]).gte("start_at", now).order("start_at"),
    ]);
    if (clientsError || nextError) throw new Error("Could not load client follow-up records.");
    const firstNext = new Map<string, string>();
    for (const n of next ?? []) if (!firstNext.has(n.client_id as string)) firstNext.set(n.client_id as string, wallParts(new Date(n.start_at as string), b.timezone).date);
    for (const c of cs ?? []) {
      out.set(c.id as string, {
        id: c.id as string, name: [c.first_name, c.last_name].filter(Boolean).join(" ") || "Client",
        next: firstNext.get(c.id as string) ?? null,
        canText: !!c.sms_opt_in && !c.sms_stopped_at && !!c.phone, canEmail: !!c.email,
      });
    }
  }
  return out;
}


export async function loadClientInsights(db: SupabaseClient, business: { id: string; timezone: string }, from: string, to: string, today: string) {
  const visits = await visitRows(db, business);
  const info = await clientInfo(db, business, [...new Set(visits.map((visit) => visit.clientId))]);
  return buildInsights(visits, info, from, to, today);
}
