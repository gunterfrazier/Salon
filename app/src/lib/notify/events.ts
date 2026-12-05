import "server-only";
import { createAdminClient } from "../supabase/admin";
import { money } from "../format";
import { formatDay, formatTime, wallParts } from "../time/zone";
import { afterQuiet } from "./engine";
import { clientRows, receiptDetails, stylistRow, type MessageRow, type ReceiptInfo } from "./outbox";
import { configuredSender } from "./provider";
import { contactFor, deliverQueued, loadBusinesses } from "./run";
import { formsForBooking } from "../forms/server";
import { rewardLine, surveyForVisit } from "../surveys/server";
import { reviewTokenFor } from "../reviews/server";

export type AppointmentEvent = "booked_online" | "booked_by_stylist" | "cancelled" | "moved" | "checked_out" | "checked_in" | "deposit_received";


const siteUrl = () => process.env.SITE_URL ?? "https://chairvana.app";

/**
 * Queue (and try to send right away) the messages for something that just
 * happened to an appointment. Never throws: a messaging problem must not undo
 * or block a booking.
 */
export async function notifyAppointment(businessId: string, appointmentId: string, event: AppointmentEvent, receipt?: ReceiptInfo, opts: { byClient?: boolean; note?: string } = {}): Promise<void> {
  try {
    const db = createAdminClient();
    const [b] = await loadBusinesses(db, siteUrl(), businessId);
    if (!b) return;
    const { salon, settings: s } = b;
    const { data: a, error } = await db
      .from("appointments")
      .select("id,staff_id,client_id,start_at,status,deposit_required_cents,calendar_token,clients(first_name,last_name,phone,email,sms_opt_in,timezone),appointment_services(sort,services(name))")
      .eq("business_id", businessId)
      .eq("id", appointmentId)
      .single();
    if (error || !a) return;
    const { data: pays } = await db.from("payments").select("amount_cents").eq("appointment_id", appointmentId).eq("kind", "deposit").eq("status", "succeeded");
    const paid = (pays ?? []).reduce((n, p) => n + p.amount_cents, 0);

    type Row = { first_name: string; last_name: string | null; phone: string | null; email: string | null; sms_opt_in: boolean; timezone: string | null };
    const c = a.clients as unknown as Row | null;
    const lines = (a.appointment_services as unknown as { sort: number; services: { name: string } | null }[]) ?? [];
    const appt = {
      id: a.id,
      start: new Date(a.start_at),
      services: [...lines].sort((x, y) => x.sort - y.sort).map((l) => l.services?.name ?? "Service"),
      depositDue: Math.max(0, a.deposit_required_cents - paid),
      calendarToken: (a.calendar_token as string | null) ?? null,
    };
    const to = { clientId: a.client_id, firstName: c?.first_name ?? "", phone: c?.phone ?? null, email: c?.email ?? null, smsOptIn: !!c?.sms_opt_in, timezone: c?.timezone ?? null };
    const name = [c?.first_name, c?.last_name].filter(Boolean).join(" ") || "A client";
    const when = `${formatDay(wallParts(appt.start, salon.timezone).date, { weekday: "short", month: "short", day: "numeric" })} ${formatTime(appt.start, salon.timezone)}`;
    const now = new Date();
    const rows: MessageRow[] = [];
    const client = (template: "confirmation" | "depositRequest" | "cancel" | "change" | "receipt" | "reviewRequest" | "surveyRequest" | "formRequest", channels: ("sms" | "email")[] | undefined, key: string, sendAfter = now, extra?: Record<string, string>) =>
      rows.push(...clientRows({ salon, settings: s, to, appt, template, channels: channels ?? ["sms"], key, sendAfter, extra }));

    if (event === "booked_online" || event === "booked_by_stylist") {
      if (a.status === "pending" && appt.depositDue > 0) {
        if (s.client.depositRequest.enabled) client("depositRequest", s.client.depositRequest.channels, `deposit-request:${a.id}`);
      } else if (["booked", "confirmed"].includes(a.status) && s.client.confirmation.enabled) client("confirmation", s.client.confirmation.channels, `confirmation:${a.id}:${appt.start.toISOString()}`);
      // Forms this visit needs (intake, color consent…): created now, link sent to the client.
      const forms = await formsForBooking(db, businessId, a.id, a.client_id, now).catch(() => []);
      if (forms.length && s.client.forms?.enabled) {
        client("formRequest", s.client.forms.channels, `forms:${a.id}`, afterQuiet(now, salon.timezone, s.quietHours), { forms: forms.map((f) => f.title).join(", "), form_link: `${salon.siteUrl}/f/${forms[0].token}` });
      }
      if (event === "booked_online" && s.stylist.newOnlineBooking.enabled) {
        const dep = appt.depositDue > 0 ? ` Deposit ${money(appt.depositDue)} due; the time is held ${s.depositHold.releaseAfterHours} hours.` : "";
        rows.push(stylistRow({ salon, staff: contactFor(b, a.staff_id), template: "stylistNewBooking", body: `New online booking: ${name}, ${appt.services.join(", ")}, ${when}.${dep}`, apptId: a.id, key: `new-booking:${a.id}`, sendAfter: now }));
      }
    }

    if (event === "deposit_received" && appt.depositDue === 0 && a.status === "booked") {
      if (s.client.confirmation.enabled) {
        client("confirmation", s.client.confirmation.channels, `confirmation:${a.id}:${appt.start.toISOString()}`);
      }
      if (s.stylist.depositReceived.enabled) {
        rows.push(stylistRow({ salon, staff: contactFor(b, a.staff_id), template: "stylistDepositReceived", body: `Deposit received for ${name}, ${when} at ${salon.name}.`, apptId: a.id, key: `deposit-received:${a.id}`, sendAfter: now }));
      }
    }

    if (event === "cancelled" && s.client.cancel.enabled) {
      // Cancelled late at night? The notice waits for quiet hours to end.
      client("cancel", s.client.cancel.channels, `cancel:${a.id}`, afterQuiet(now, salon.timezone, s.quietHours));
    }

    if (event === "moved" && s.client.change.enabled) {
      client("change", s.client.change.channels, `change:${a.id}:${appt.start.toISOString()}`, afterQuiet(now, salon.timezone, s.quietHours));
    }

    // The client changed it themselves (client portal): let the stylist know.
    if (opts.byClient && (event === "cancelled" || event === "moved") && s.stylist.changeOrCancel.enabled) {
      const what = event === "cancelled" ? "cancelled" : "moved to";
      rows.push(stylistRow({ salon, staff: contactFor(b, a.staff_id), template: "stylistClientChange", body: `${name} ${what} ${event === "cancelled" ? `their ${when}` : when} appointment (${appt.services.join(", ")}).${opts.note ? ` ${opts.note}` : ""}`, apptId: a.id, key: `client-${event}:${a.id}:${appt.start.toISOString()}`, sendAfter: now }));
    }

    if (event === "checked_in" && s.stylist.checkIn.enabled) {
      rows.push(stylistRow({ salon, staff: contactFor(b, a.staff_id), template: "stylistCheckIn", body: `${name} is here for ${formatTime(appt.start, salon.timezone)}: ${appt.services.join(", ")}.`, apptId: a.id, key: `checkin:${a.id}`, sendAfter: now }));
    }

    if (event === "checked_out") {
      if (receipt && s.client.receipt.enabled) client("receipt", s.client.receipt.channels, `receipt:${a.id}`, now, receiptDetails(receipt));
      // The salon's survey, when this visit gets one. It replaces the review request (its thank-you page offers the review link).
      const survey = await surveyForVisit(db, businessId, a.id, "auto", now).catch(() => null);
      if (survey) {
        const at = new Date(now.getTime() + survey.settings.afterHours * 3_600_000);
        const reward = await rewardLine(db, survey.settings).catch(() => "");
        client("surveyRequest", survey.settings.channels, `survey:${a.id}`, afterQuiet(at, salon.timezone, s.quietHours), { survey_link: `${salon.siteUrl}/q/${survey.token}`, reward: reward ? `${reward} ` : "" });
      } else if (s.client.reviewRequest.enabled) {
        // Our own review link: happy clients are then invited to post on Google too.
        const token = await reviewTokenFor(db, { id: a.id, business_id: businessId, client_id: a.client_id, staff_id: a.staff_id }, appt.services).catch(() => null);
        const at = new Date(now.getTime() + s.client.reviewRequest.afterHours * 3_600_000);
        if (token) client("reviewRequest", s.client.reviewRequest.channels, `review:${a.id}`, afterQuiet(at, salon.timezone, s.quietHours), { review_link: `${salon.siteUrl}/r/${token}` });
      }
    }

    if (!rows.length) return;
    const { data: inserted, error: insErr } = await db.from("messages").upsert(rows, { onConflict: "business_id,dedupe_key,channel", ignoreDuplicates: true }).select("id");
    if (insErr) throw new Error(insErr.message);
    const ids = (inserted ?? []).map((r) => r.id as string);
    if (ids.length) await deliverQueued(db, configuredSender(), now, new Map([[salon.id, salon.name]]), ids);
  } catch (e) {
    console.error(`[messages] ${event} ${appointmentId}: ${(e as Error).message}`);
  }
}

/** An alert to a stylist (or the owner) that isn't about one appointment. Never throws. */
export async function notifyStaff(businessId: string, staffId: string | null, template: string, body: string, key: string, toggle: (s: Awaited<ReturnType<typeof loadBusinesses>>[number]["settings"]) => boolean): Promise<void> {
  try {
    const db = createAdminClient();
    const [b] = await loadBusinesses(db, siteUrl(), businessId);
    if (!b || !toggle(b.settings)) return;
    const now = new Date();
    const row = stylistRow({ salon: b.salon, staff: contactFor(b, staffId), template, body, apptId: null, key, sendAfter: now });
    const { data: inserted, error } = await db.from("messages").upsert([row], { onConflict: "business_id,dedupe_key,channel", ignoreDuplicates: true }).select("id");
    if (error) throw new Error(error.message);
    const ids = (inserted ?? []).map((r) => r.id as string);
    if (ids.length) await deliverQueued(db, configuredSender(), now, new Map([[b.salon.id, b.salon.name]]), ids);
  } catch (e) {
    console.error(`[messages] ${template}: ${(e as Error).message}`);
  }
}

/** A one-off message to a client that isn't tied to an appointment (e.g. "please fill out this form"). Never throws. */
export async function notifyClient(businessId: string, clientId: string, template: "formRequest", key: string, extra: Record<string, string>): Promise<{ sent: boolean; why?: string }> {
  try {
    const db = createAdminClient();
    const [b] = await loadBusinesses(db, siteUrl(), businessId);
    if (!b) return { sent: false, why: "Salon not found" };
    const { data: c } = await db.from("clients").select("first_name,phone,email,sms_opt_in").eq("id", clientId).eq("business_id", businessId).single();
    if (!c) return { sent: false, why: "Client not found" };
    const now = new Date();
    const toggle = b.settings.client.forms;
    const rows = clientRows({ salon: b.salon, settings: b.settings, to: { clientId, firstName: c.first_name, phone: c.phone, email: c.email, smsOptIn: c.sms_opt_in }, appt: null, template, channels: toggle?.channels ?? ["sms", "email"], key, sendAfter: now, extra });
    const queued = rows.filter((r) => r.status === "queued");
    const { data: inserted, error } = await db.from("messages").upsert(rows, { onConflict: "business_id,dedupe_key,channel", ignoreDuplicates: true }).select("id");
    if (error) throw new Error(error.message);
    const ids = (inserted ?? []).map((r) => r.id as string);
    if (ids.length) await deliverQueued(db, configuredSender(), now, new Map([[b.salon.id, b.salon.name]]), ids);
    return queued.length ? { sent: true } : { sent: false, why: rows.map((r) => r.error).filter(Boolean).join("; ") || "No way to reach them" };
  } catch (e) {
    console.error(`[messages] ${template}: ${(e as Error).message}`);
    return { sent: false, why: "Couldn't send" };
  }
}

/**
 * "Your stylist is out sick: pick a new time" for one appointment, by text
 * and/or email (the salon's change-notice channels; quiet hours respected).
 * Never throws.
 */
export async function notifySickOffer(businessId: string, appointmentId: string, link: string, stylist: string, attempt = 0): Promise<{ sent: boolean; why?: string }> {
  try {
    const db = createAdminClient();
    const [b] = await loadBusinesses(db, siteUrl(), businessId);
    if (!b) return { sent: false, why: "Salon not found" };
    const { data: a } = await db
      .from("appointments")
      .select("id,client_id,start_at,calendar_token,clients(first_name,phone,email,sms_opt_in,timezone),appointment_services(sort,services(name))")
      .eq("business_id", businessId)
      .eq("id", appointmentId)
      .single();
    if (!a) return { sent: false, why: "Appointment not found" };
    const c = a.clients as unknown as { first_name: string; phone: string | null; email: string | null; sms_opt_in: boolean; timezone: string | null } | null;
    const lines = (a.appointment_services as unknown as { sort: number; services: { name: string } | null }[]) ?? [];
    const now = new Date();
    const rows = clientRows({
      salon: b.salon,
      settings: b.settings,
      to: { clientId: a.client_id, firstName: c?.first_name ?? "", phone: c?.phone ?? null, email: c?.email ?? null, smsOptIn: !!c?.sms_opt_in, timezone: c?.timezone ?? null },
      appt: { id: a.id, start: new Date(a.start_at), services: [...lines].sort((x, y) => x.sort - y.sort).map((l) => l.services?.name ?? "Service"), depositDue: 0, calendarToken: (a.calendar_token as string | null) ?? null },
      template: "sickReschedule",
      channels: b.settings.client.change.channels?.length ? b.settings.client.change.channels : ["sms", "email"],
      key: `sick:${appointmentId}:${link.slice(-12)}${attempt ? `:${attempt}` : ""}`,
      sendAfter: afterQuiet(now, b.salon.timezone, b.settings.quietHours),
      extra: { stylist, sick_link: link },
    });
    const { data: inserted, error } = await db.from("messages").upsert(rows, { onConflict: "business_id,dedupe_key,channel", ignoreDuplicates: true }).select("id");
    if (error) throw new Error(error.message);
    const ids = (inserted ?? []).map((r) => r.id as string);
    if (ids.length) await deliverQueued(db, configuredSender(), now, new Map([[b.salon.id, b.salon.name]]), ids);
    const queued = rows.filter((r) => r.status === "queued");
    return queued.length ? { sent: true } : { sent: false, why: rows.map((r) => r.error).filter(Boolean).join("; ") || "No way to reach them" };
  } catch (e) {
    console.error(`[messages] sickReschedule: ${(e as Error).message}`);
    return { sent: false, why: "Couldn't send" };
  }
}

/** "You're almost up" to someone in the walk-in line (text, else email). Never throws. */
export async function notifyWalkinNext(businessId: string, clientId: string, walkinId: string, link: string): Promise<{ sent: boolean; why?: string }> {
  try {
    const db = createAdminClient();
    const [b] = await loadBusinesses(db, siteUrl(), businessId);
    if (!b) return { sent: false, why: "Salon not found" };
    const { data: c } = await db.from("clients").select("first_name,phone,email,sms_opt_in").eq("id", clientId).eq("business_id", businessId).single();
    if (!c) return { sent: false, why: "Client not found" };
    const now = new Date();
    // Texts only go to people who agreed; otherwise email if we have it.
    const channels: ("sms" | "email")[] = c.phone && c.sms_opt_in ? ["sms"] : ["email"];
    const rows = clientRows({ salon: b.salon, settings: b.settings, to: { clientId, firstName: c.first_name, phone: c.phone, email: c.email, smsOptIn: c.sms_opt_in }, appt: null, template: "walkinNext", channels, key: `walkin:${walkinId}`, sendAfter: now, extra: { walkin_link: link } });
    const { data: inserted, error } = await db.from("messages").upsert(rows, { onConflict: "business_id,dedupe_key,channel", ignoreDuplicates: true }).select("id");
    if (error) throw new Error(error.message);
    const ids = (inserted ?? []).map((r) => r.id as string);
    if (ids.length) await deliverQueued(db, configuredSender(), now, new Map([[b.salon.id, b.salon.name]]), ids);
    return rows.some((r) => r.status === "queued") ? { sent: true } : { sent: false, why: rows.map((r) => r.error).filter(Boolean).join("; ") };
  } catch (e) {
    console.error(`[messages] walkinNext: ${(e as Error).message}`);
    return { sent: false, why: "Couldn't send" };
  }
}

/** The front desk texts/emails a visit's survey link now. Sent once per visit. */
export async function sendSurveyNow(businessId: string, appointmentId: string, token: string, channels: ("sms" | "email")[], reward: string): Promise<{ sent: boolean; why?: string }> {
  try {
    const db = createAdminClient();
    const [b] = await loadBusinesses(db, siteUrl(), businessId);
    if (!b) return { sent: false, why: "Salon not found." };
    const { data: a } = await db.from("appointments").select("id,client_id,start_at,clients(first_name,phone,email,sms_opt_in,timezone)").eq("business_id", businessId).eq("id", appointmentId).single();
    if (!a) return { sent: false, why: "Visit not found." };
    const c = a.clients as unknown as { first_name: string; phone: string | null; email: string | null; sms_opt_in: boolean; timezone: string | null } | null;
    const now = new Date();
    const rows = clientRows({
      salon: b.salon, settings: b.settings,
      to: { clientId: a.client_id, firstName: c?.first_name ?? "", phone: c?.phone ?? null, email: c?.email ?? null, smsOptIn: !!c?.sms_opt_in, timezone: c?.timezone ?? null },
      appt: null, template: "surveyRequest", channels, key: `survey-share:${a.id}`, sendAfter: now,
      extra: { survey_link: `${b.salon.siteUrl}/q/${token}`, reward: reward ? `${reward} ` : "" },
    });
    const queued = rows.filter((r) => r.status === "queued");
    if (!queued.length) return { sent: false, why: rows.map((r) => r.error).filter(Boolean).join("; ") || "No way to reach this client." };
    const { data: inserted, error } = await db.from("messages").upsert(rows, { onConflict: "business_id,dedupe_key,channel", ignoreDuplicates: true }).select("id");
    if (error) throw new Error(error.message);
    const ids = (inserted ?? []).map((r) => r.id as string);
    if (!ids.length) return { sent: false, why: "Already sent for this visit." };
    await deliverQueued(db, configuredSender(), now, new Map([[b.salon.id, b.salon.name]]), ids);
    return { sent: true };
  } catch (e) {
    console.error(`[messages] survey share ${appointmentId}: ${(e as Error).message}`);
    return { sent: false, why: "Couldn't send it. Try again." };
  }
}
