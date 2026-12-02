import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { phoneKey } from "../clients/import";
import { pendingForms } from "../forms/server";
import { notifyAppointment } from "../notify/events";
import { addDays, formatTime, todayIn, zonedToUtc } from "../time/zone";
import { joinLine, loadLine, type LineBusiness } from "../walkins/server";

/**
 * Client check-in at a tablet in the waiting area. Shared by the signed-in
 * kiosk page and locked kiosk tablets, so both behave the same.
 */

export interface KioskMatch {
  appointmentId: string;
  /** First name and last initial only: the kiosk faces the waiting area. */
  name: string;
  time: string;
  services: string[];
  checkedIn: boolean;
}

type Fail = { ok: false; error: string };
const HERE = "Something went wrong. Please let your stylist know you're here.";

/** Today's appointments for the phone number typed at the kiosk. */
export async function lookupToday(db: SupabaseClient, biz: { id: string; timezone: string }, phone: string): Promise<{ ok: true; matches: KioskMatch[] } | Fail> {
  const key = phoneKey(phone);
  if (key.length !== 10) return { ok: false, error: "Enter your 10-digit mobile number." };
  const tz = biz.timezone;
  const today = todayIn(tz);
  const { data: clients, error } = await db.from("clients").select("id,phone").eq("business_id", biz.id).ilike("phone", `%${key.slice(-4)}%`).limit(200);
  if (error) return { ok: false, error: HERE };
  const ids = (clients ?? []).filter((c) => phoneKey(c.phone) === key).map((c) => c.id as string);
  if (!ids.length) return { ok: true, matches: [] };
  const { data: appts } = await db
    .from("appointments")
    .select("id,start_at,status,clients(first_name,last_name),appointment_services(sort,services(name))")
    .eq("business_id", biz.id)
    .in("client_id", ids)
    .in("status", ["pending", "booked", "confirmed", "checked_in"])
    .gte("start_at", zonedToUtc(today, 0, tz).toISOString())
    .lt("start_at", zonedToUtc(addDays(today, 1), 0, tz).toISOString())
    .order("start_at");
  return {
    ok: true,
    matches: (appts ?? []).map((a) => {
      const c = a.clients as unknown as { first_name: string; last_name: string | null } | null;
      const lines = (a.appointment_services as unknown as { sort: number; services: { name: string } | null }[]) ?? [];
      return {
        appointmentId: a.id,
        name: `${c?.first_name ?? ""}${c?.last_name ? ` ${c.last_name[0]}.` : ""}`,
        time: formatTime(new Date(a.start_at), tz),
        services: [...lines].sort((x, y) => x.sort - y.sort).map((l) => l.services?.name ?? "Service"),
        checkedIn: a.status === "checked_in",
      };
    }),
  };
}

/** "I'm here": marks today's appointment checked in and alerts the stylist. The phone must match again. */
export async function checkInToday(db: SupabaseClient, biz: { id: string; timezone: string }, appointmentId: string, phone: string): Promise<{ ok: true; forms: { token: string; title: string }[] } | Fail> {
  const found = await lookupToday(db, biz, phone);
  if (!found.ok) return found;
  if (!found.matches.some((m) => m.appointmentId === appointmentId)) return { ok: false, error: "We couldn't find that appointment. Please let your stylist know you're here." };
  const { data, error } = await db.from("appointments").update({ status: "checked_in" })
    .eq("business_id", biz.id).eq("id", appointmentId).in("status", ["booked", "confirmed", "pending"]).select("id");
  if (error) return { ok: false, error: HERE };
  if (data?.length) await notifyAppointment(biz.id, appointmentId, "checked_in");
  // Forms still to fill in (consent, intake…): offered right on the tablet.
  const { data: a } = await db.from("appointments").select("client_id").eq("id", appointmentId).single();
  const forms = a ? (await pendingForms(db, biz.id, a.client_id)).map((f) => ({ token: f.token, title: f.title })) : [];
  return { ok: true, forms };
}

/** The salon fields the walk-in line needs, for a tablet with no one signed in. */
export async function lineBusinessById(db: SupabaseClient, businessId: string): Promise<LineBusiness | null> {
  const { data } = await db.from("businesses").select("id,name,timezone,business_hours,holidays,walkin_settings").eq("id", businessId).maybeSingle();
  return (data as LineBusiness | null) ?? null;
}

/** A walk-in at the tablet: join the line, then their place and wait. */
export async function joinAtKiosk(db: SupabaseClient, b: LineBusiness, name: string, phone: string): Promise<{ ok: true; place: number; wait: string } | Fail> {
  const r = await joinLine(db, b, { name, phone, serviceIds: [], requested: null, source: "kiosk" });
  if (!r.ok) return r;
  const line = await loadLine(db, b);
  const i = line.waiting.findIndex((w) => w.id === r.id);
  return { ok: true, place: i + 1, wait: i >= 0 ? line.waiting[i].wait : "" };
}
