import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { featuresOf } from "../features/server";
import { cleanWalkinSettings } from "../walkins/engine";
import { lineBusinessBySlug } from "../walkins/server";
import { loadPublicBusiness, loadPublicServices } from "../data/public-booking";
import { waitlistAvailability, type WaitlistCriteria } from "./availability";
import { clientRows, type SalonInfo } from "../notify/outbox";
import type { Channel, NotificationSettings } from "../notify/settings";
import { todayIn, wallParts, tzAbbrev, zonedToUtc } from "../time/zone";
import { isFulfilled, listOpenings, offerFor, slotKey, type WaitEntry } from "./match";

interface Row {
  id: string;
  client_id: string;
  staff_id: string | null;
  service_ids: string[];
  weekdays: number[];
  time_from: number;
  time_to: number;
  date_from: string;
  date_to: string;
  offers: number;
  offer_token: string;
  last_offered_slots: string[];
  created_at: string;
  clients: { first_name: string; phone: string | null; email: string | null; sms_opt_in: boolean } | null;
}

const toEntry = (r: Row): WaitEntry => ({
  id: r.id,
  clientId: r.client_id,
  staffId: r.staff_id,
  serviceIds: r.service_ids,
  weekdays: r.weekdays,
  timeFrom: r.time_from,
  timeTo: r.time_to,
  dateFrom: r.date_from,
  dateTo: r.date_to,
  lastOfferedSlots: r.last_offered_slots ?? [],
  createdAt: new Date(r.created_at),
});

/**
 * One pass over a salon's waitlist: close entries that are past or already
 * booked, and offer new openings to the rest. Queues each offer and records its slots in one transaction.
 */
export async function waitlistOffers(db: SupabaseClient, salon: SalonInfo, settings: NotificationSettings, now: Date): Promise<number> {
  const tz = salon.timezone;
  const today = todayIn(tz, now);
  const nowIso = now.toISOString();

  // Past their last day: expired.
  await db.from("waitlist").update({ status: "expired", closed_at: nowIso }).eq("business_id", salon.id).eq("status", "active").lt("date_to", today);

  const { data, error } = await db
    .from("waitlist")
    .select("id,client_id,staff_id,service_ids,weekdays,time_from,time_to,date_from,date_to,offers,offer_token,last_offered_slots,created_at,clients(first_name,phone,email,sms_opt_in)")
    .eq("business_id", salon.id)
    .eq("status", "active");
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as Row[];
  if (!rows.length) return 0;

  // Booked since joining? Close those first.
  const { data: appts, error: appointmentError } = await db
    .from("appointments")
    .select("client_id,staff_id,start_at,created_at,appointment_services(service_id)")
    .eq("business_id", salon.id)
    .in("client_id", [...new Set(rows.map((r) => r.client_id))])
    .in("status", ["pending", "booked", "confirmed", "checked_in", "in_service", "completed"])
    .gte("start_at", zonedToUtc(today, 0, tz).toISOString());
  if (appointmentError) throw new Error(appointmentError.message);
  const booked = ((appts ?? []) as unknown as { client_id: string; staff_id: string; start_at: string; created_at: string; appointment_services: { service_id: string }[] }[]).map((a) => ({
    clientId: a.client_id,
    staffId: a.staff_id,
    ...wallParts(new Date(a.start_at), tz),
    serviceIds: a.appointment_services.map((s) => s.service_id),
    createdAt: new Date(a.created_at),
  }));
  const open: Row[] = [];
  for (const r of rows) {
    if (isFulfilled(toEntry(r), booked)) await db.from("waitlist").update({ status: "booked", closed_at: nowIso }).eq("id", r.id).eq("status", "active");
    else open.push(r);
  }

  const toggle = settings.client.waitlist;
  if (!toggle?.enabled || !open.length || !salon.slug) return 0;
  const [b, line, features] = await Promise.all([
    loadPublicBusiness({ slug: salon.slug }),
    lineBusinessBySlug(db, salon.slug),
    featuresOf(salon.id, db),
  ]);
  if (!b || !features.has("waitlist") || (line && cleanWalkinSettings(line.walkin_settings).mode === "only")) return 0;
  const menu = await loadPublicServices(b.id);
  let queued = 0;
  const searches = new Map<string, ReturnType<typeof waitlistAvailability>>();

  for (const r of open) {
    const e = toEntry(r);
    if (!r.clients) continue;
    const criteria: WaitlistCriteria = {
      staffId: e.staffId, serviceIds: e.serviceIds, weekdays: e.weekdays,
      timeFrom: e.timeFrom, timeTo: e.timeTo, dateFrom: e.dateFrom, dateTo: e.dateTo,
    };
    const key = JSON.stringify(criteria);
    let search = searches.get(key);
    if (!search) {
      search = waitlistAvailability(b, menu, criteria, now);
      searches.set(key, search);
    }
    const { services, openings } = await search;
    const offer = offerFor(e, openings);
    if (!offer.length) continue;
    const first = offer[0];
    const link = `${salon.siteUrl}/s/${salon.slug}/waitlist/${r.offer_token}`;
    const msgs = clientRows({
      salon,
      settings,
      to: { clientId: r.client_id, firstName: r.clients.first_name, phone: r.clients.phone, email: r.clients.email, smsOptIn: r.clients.sms_opt_in },
      appt: null,
      template: "waitlistOffer",
      channels: [...new Set<Channel>(toggle.channels ?? ["sms"])],
      key: null,
      sendAfter: now,
      extra: {
        services: services.map((s) => s.name).join(", "),
        openings: offer.length === 1 ? listOpenings(offer, tzAbbrev(zonedToUtc(first.date, first.minutes, tz), tz)) : `${offer.length} new matching times`,
        waitlist_link: link,
      },
    });
    if (!msgs.length) continue;
    const { data: count, error: queueError } = await db.rpc("queue_waitlist_offer", {
      p_business: salon.id, p_entry: e.id, p_offer_count: r.offers, p_slots: offer.map(slotKey),
      p_now: nowIso, p_messages: msgs.map((m) => m.body.includes(link) ? m : { ...m, body: `${m.body.trim()}\n${link}` }),
    });
    if (queueError) throw new Error(queueError.message);
    queued += Number(count ?? 0);
  }
  return queued;
}
