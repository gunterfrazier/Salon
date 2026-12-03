"use server";

import { revalidatePath } from "next/cache";
import { lastFour, parseCardInput } from "@/lib/giftcards/card-input";
import { buildBooking, toBookable, type ServiceRow } from "@/lib/booking/build";
import { checkoutTotals, settleCancel, splitGift } from "@/lib/checkout/settle";
import { findGiftCard, usablePackages, type ClientPackageInfo } from "@/lib/data/prepaid";
import { checkPromo } from "@/lib/promo/server";
import { afterCheckout, availableRewards, type Reward } from "@/lib/promo/rewards";
import { promoLabel } from "@/lib/promo/promo";
import { cancelDefaults, staffCanChangeDeposit, type ChargeOption } from "@/lib/policy/engine";
import { collisions, openTimes, outsideHours } from "@/lib/booking/overrides";
import { denied, getContext } from "@/lib/context";
import { loadClientStates, reviveClientState, type ClientStateJSON } from "@/lib/data/clients";
import { addDays, formatDay, formatTimeRange, isDateStr, parseHHMM, todayIn, toHHMM, zonedToUtc } from "@/lib/time/zone";
import { NEW_CLIENT_STATE } from "@/lib/ui/standing";
import { loadBusyRange, loadDaysOff } from "@/lib/data/schedule";
import { blockedDuring, closureForDate, isClosedDay, mergeHolidays } from "@/lib/schedule/holidays";
import { bookingSettings } from "@/lib/booking/availability";
import { findOpenings, searchWindow, type Opening, type SearchCriteria } from "@/lib/booking/search";
import { menu } from "@/lib/menu";
import { suggestOrder } from "@/lib/schedule/plan";
import { notifyAppointment } from "@/lib/notify/events";
import { moveStarts } from "@/lib/booking/move";
import { canBookFor, sharingFor } from "@/lib/staff/sharing";
import { asDoneBy, hoursFor, offersAll, STAFF_COLS, toStylists, type StaffRow, type Stylist } from "@/lib/staff/stylists";
import { parseRange } from "@/lib/data/calendar";
import { loadProducts, supplyWarnings } from "@/lib/data/inventory";
import { lineTitle, salesProductLabel, sellableProduct } from "@/lib/inventory/stock";
import { money } from "@/lib/format";
import { bookingId, canBookFromInbox, inboxBookingClient, savedInboxBooking } from "@/lib/inbox/booking";
import { createAdminClient } from "@/lib/supabase/admin";

export async function fetchClientState(clientId: string): Promise<ClientStateJSON | null> {
  const ctx = await getContext();
  const states = await loadClientStates(ctx.supabase, ctx.business.id, [clientId]);
  return states[clientId] ?? null;
}

/** Inventory warnings for a client's usual color (from their last formula). */
export async function supplyFor(clientId: string): Promise<string[]> {
  if (!/^[0-9a-f-]{36}$/.test(clientId)) return [];
  const ctx = await getContext();
  try {
    return await supplyWarnings(ctx.supabase, ctx.business.id, clientId);
  } catch {
    return [];
  }
}

/** Active, bookable stylists in this salon. */
async function stylistsOf(ctx: Ctx): Promise<Stylist[]> {
  const { data, error } = await ctx.supabase.from("staff").select(STAFF_COLS).eq("business_id", ctx.business.id);
  if (error) throw new Error(error.message);
  return toStylists((data ?? []) as StaffRow[]);
}

/** The stylist to book with (validated), or an error. Without "everyone's appointments", only yourself. */
async function pickStylist(ctx: Ctx, staffId: string | null | undefined): Promise<Stylist | { error: string }> {
  const list = await stylistsOf(ctx);
  const id = staffId || (list.some((x) => x.id === ctx.staff.id) ? ctx.staff.id : list[0]?.id);
  const s = list.find((x) => x.id === id);
  if (!s) return { error: list.length ? "Pick a stylist." : "No one on the team takes appointments yet. Turn it on in Team." };
  if (s.id !== ctx.staff.id && !ctx.can("calendar.all")) return { error: "You can only book your own appointments." };
  if (!canBookFor(viewerOf(ctx), s)) return { error: `${s.name} books their own appointments.` };
  return s;
}

const viewerOf = (ctx: Ctx) => ({ staffId: ctx.staff.id, role: ctx.staff.role, all: ctx.can("calendar.all") });

/**
 * Someone without "everyone's appointments" may only act on their own; a booth
 * renter may also keep their appointments to themselves or the front desk.
 */
async function notMine(ctx: Ctx, apptStaffId: string): Promise<{ ok: false; error: string } | null> {
  if (apptStaffId === ctx.staff.id) return null;
  if (!ctx.can("calendar.all")) return { ok: false, error: "That's another stylist's appointment." };
  const { data: row } = await ctx.supabase.from("staff").select("id,role,pay_type,calendar_sharing").eq("business_id", ctx.business.id).eq("id", apptStaffId).maybeSingle();
  if (row && !canBookFor(viewerOf(ctx), { id: row.id as string, sharing: sharingFor(row) })) return { ok: false, error: "That stylist handles their own appointments." };
  return null;
}

export async function advanceAppointment(appointmentId: string, status: "checked_in" | "in_service") {
  const ctx = await getContext();
  const no = denied(ctx, "booking.manage");
  if (no) return no;
  if (!/^[0-9a-f-]{36}$/.test(appointmentId) || (status !== "checked_in" && status !== "in_service")) {
    return { ok: false as const, error: "Invalid appointment update." };
  }
  const { supabase, business } = ctx;
  const { data: appointment } = await supabase.from("appointments").select("staff_id,status,start_at")
    .eq("business_id", business.id).eq("id", appointmentId).maybeSingle();
  if (!appointment) return { ok: false as const, error: "Appointment not found." };
  const restricted = await notMine(ctx, appointment.staff_id);
  if (restricted) return restricted;
  if (appointment.status === status) return { ok: true as const };

  const prior = status === "checked_in" ? ["booked", "confirmed"] : ["checked_in"];
  if (!prior.includes(appointment.status)) return { ok: false as const, error: "This appointment has changed. Reopen it to see its current status." };
  const { data } = await supabase.from("appointments").update({ status })
    .eq("business_id", business.id).eq("id", appointmentId)
    .eq("staff_id", appointment.staff_id).eq("start_at", appointment.start_at).eq("status", appointment.status)
    .select("id").maybeSingle();
  if (!data) return { ok: false as const, error: "Couldn’t update this appointment. Reopen it and try again." };
  revalidatePath("/app/today");
  revalidatePath("/app/calendar");
  if (status === "checked_in") await notifyAppointment(business.id, appointmentId, "checked_in");
  return { ok: true as const };
}

export interface BookingRequest {
  /** Stylist; defaults to yourself (if you take appointments) or the first stylist. */
  staffId?: string | null;
  clientId?: string;
  newClient?: { firstName: string; lastName?: string; phone?: string; email?: string; smsOptIn?: boolean };
  serviceIds: string[];
  date: string;
  time: string;
  depositCents?: number;
  /** Book with no deposit, even though the policy asks for one (needs permission). */
  waiveDeposit?: boolean;
  notes?: string;
  /** Stylist confirmed booking on a day the salon is scheduled to be closed. */
  confirmClosed?: boolean;
  /** Stylist confirmed booking outside their working hours. */
  confirmOutsideHours?: boolean;
  /** Stylist confirmed a double-booking. */
  confirmOverlap?: boolean;
  inbox?: { threadId: string; requestId: string; total: number; deposit: number; minutes: number };
}

/** Things the stylist has to confirm before the booking is saved. */
export interface BookingWarnings {
  outsideHours?: string;
  overlap?: string;
}

export type BookingResponse =
  | { ok: true; appointmentId: string }
  | { ok: false; error: string; closed?: { label: string; kind: "holiday" | "day_off" | "blocked_hours" }; confirm?: BookingWarnings };

const clean = (s?: string) => (s ?? "").trim() || null;

/**
 * Save a stylist-created appointment. Everything is recomputed here from the
 * database (prices, times, deposit), never trusted from the browser.
 */
export async function createAppointment(req: BookingRequest): Promise<BookingResponse> {
  const ctx = await getContext();
  const no = denied(ctx, "booking.manage");
  if (no) return no;
  const { supabase, business } = ctx;

  const inbox = req.inbox;
  if (inbox) {
    if (!canBookFromInbox(ctx) || !bookingId(inbox.threadId) || !bookingId(inbox.requestId)) {
      return { ok: false, error: "This Inbox booking is unavailable." };
    }
    try {
      const saved = await savedInboxBooking(ctx, inbox.threadId, inbox.requestId);
      if (saved) return saved.appointment_id
        ? { ok: true, appointmentId: saved.appointment_id }
        : { ok: false, error: "The original booking was removed." };
      const clientId = await inboxBookingClient(ctx, inbox.threadId);
      if (!clientId || req.clientId !== clientId) return { ok: false, error: "The conversation’s verified client has changed. Return to Inbox." };
    } catch {
      return { ok: false, error: "Couldn’t verify this Inbox booking. Try again." };
    }
  }

  const inboxSlotChanged = async (): Promise<BookingResponse> => {
    const saved = inbox ? await savedInboxBooking(ctx, inbox.threadId, inbox.requestId).catch(() => null) : null;
    return saved?.appointment_id ? { ok: true, appointmentId: saved.appointment_id }
      : { ok: false, error: "That opening is no longer available. Refresh and choose another time." };
  };

  if (!isDateStr(req.date) || (inbox && (req.date < todayIn(business.timezone) || addDays(req.date, 0) !== req.date))) return { ok: false, error: "Pick a date." };
  let minutes: number;
  try {
    minutes = parseHHMM(req.time);
  } catch {
    return { ok: false, error: "Pick a start time." };
  }
  if (!Array.isArray(req.serviceIds) || req.serviceIds.length === 0 || (inbox && new Set(req.serviceIds).size !== req.serviceIds.length)) return { ok: false, error: "Pick at least one service." };
  if (!req.clientId && !clean(req.newClient?.firstName)) return { ok: false, error: "Pick a client or enter a new client's first name." };
  const stylist = await pickStylist(ctx, req.staffId);
  if ("error" in stylist) return { ok: false, error: stylist.error };
  if (!offersAll(stylist, req.serviceIds)) return { ok: false, error: `${stylist.name} doesn't offer all of these services. Pick another stylist, or add the services in Team.` };

  // Services, in the order chosen.
  const { data: rows, error: svcErr } = await supabase
    .from("services")
    .select("id,key,name,price_type,price_cents,estimated_hours,active_min,processing_min,finish_min,deposit_category,stage,includes,is_add_on")
    .eq("business_id", business.id)
    .eq("archived", false)
    .in("id", req.serviceIds);
  if (svcErr) return { ok: false, error: svcErr.message };
  const byId = new Map((rows as ServiceRow[]).map((r) => [r.id, r]));
  if (req.serviceIds.some((id) => !byId.has(id))) return { ok: false, error: "One of the services is no longer on the menu (archived or removed). Refresh and pick again." };
  // As this stylist does them: their own price and time, if the salon allows it.
  const services = asDoneBy(req.serviceIds.map((id) => toBookable(byId.get(id)!)), stylist);

  // Client: existing, or create a new one.
  let clientId = req.clientId ?? null;
  let state = NEW_CLIENT_STATE;
  if (clientId) {
    const states = await loadClientStates(supabase, business.id, [clientId]);
    if (!states[clientId]) return { ok: false, error: "Client not found." };
    state = reviveClientState(states[clientId]);
  }

  // Lowering or waiving a deposit: the salon's policy must allow it, and so must this person's access.
  const mayChangeDeposit = !inbox && ctx.can("deposits.override") && staffCanChangeDeposit(business.policy_settings);
  if (req.waiveDeposit && !mayChangeDeposit) return { ok: false, error: "You can't waive this deposit. Ask the salon owner." };
  const result = buildBooking({
    services,
    start: zonedToUtc(req.date, minutes, business.timezone),
    rules: business.pricing_rules.bundles ?? [],
    policy: business.policy_settings,
    client: state,
    now: new Date(),
    depositCents: inbox ? undefined : req.depositCents,
    depositOverride: mayChangeDeposit ? (req.waiveDeposit ? "waive" : "amount") : undefined,
  });
  if (result.errors.length) return { ok: false, error: result.errors[0] };
  if (inbox) {
    if (result.priced.total !== inbox.total || result.depositCents !== inbox.deposit || result.plan.totalMinutes !== inbox.minutes) {
      return { ok: false, error: "The quote, deposit, or duration changed. Reopen booking review and confirm the updated details." };
    }
    const current = await openTimesFor({ date: req.date, staffId: stylist.id, serviceIds: req.serviceIds });
    if (!current.ok || !current.times.includes(req.time) || result.plan.start <= new Date()) {
      return inboxSlotChanged();
    }
  }

  // Outside working hours, or on top of another appointment: allowed, but only once confirmed.
  const tz = business.timezone;
  const warnings: BookingWarnings = {};
  const off = outsideHours(req.date, minutes, result.plan.totalMinutes, hoursFor(stylist, business.business_hours));
  if (off) warnings.outsideHours = off === "not a working day" ? `${stylist.name.split(" ")[0]} doesn't usually work ${formatDay(req.date, { weekday: "long" })}s.` : `This ${off === "starts before opening" ? "starts before" : "runs past"} ${stylist.name.split(" ")[0]}'s hours.`;
  const mineBusy = result.payload.services.flatMap((l) => l.busy.map((b) => ({ start: new Date(b.start), end: new Date(b.end) })));
  const busy = mineBusy.length ? await loadBusyRange(supabase, business.id, stylist.id, result.plan.start, result.plan.end) : [];
  const hits = collisions(mineBusy, busy);
  if (hits.length) warnings.overlap = `Overlaps ${stylist.name.split(" ")[0]}'s other booked time (${hits.map((h) => formatTimeRange(h.start, h.end, tz)).join(", ")}).`;
  if (inbox && (warnings.outsideHours || warnings.overlap)) {
    return inboxSlotChanged();
  }
  const unconfirmed: BookingWarnings = {
    ...(warnings.outsideHours && !req.confirmOutsideHours ? { outsideHours: warnings.outsideHours } : {}),
    ...(warnings.overlap && !req.confirmOverlap ? { overlap: warnings.overlap } : {}),
  };
  if (Object.keys(unconfirmed).length) return { ok: false, error: "Please confirm.", confirm: unconfirmed };
  if ((warnings.outsideHours || warnings.overlap) && !ctx.can("booking.override")) {
    return { ok: false, error: warnings.overlap ? "Your access doesn't allow double-booking. Pick an open time." : "Your access doesn't allow booking outside working hours. Pick an open time." };
  }

  // Scheduled closure? Needs the stylist's confirmation (they may override).
  if (inbox || !req.confirmClosed) {
    const daysOff = await loadDaysOff(supabase, business.id, result.plan.start, result.plan.end);
    const rules = mergeHolidays(business.holidays);
    const day = closureForDate(req.date, business.timezone, rules, daysOff);
    const blocked = blockedDuring(result.plan.start, result.plan.end, daysOff);
    if (inbox && (day && day.kind !== "blocked_hours" || blocked)) {
      return { ok: false, error: "The salon is closed or the time is blocked. Refresh and choose another time." };
    }
    if (day && day.kind !== "blocked_hours") return { ok: false, error: `The salon is scheduled to be closed: ${day.label}.`, closed: day };
    if (blocked) return { ok: false, error: `That time is blocked: ${blocked.reason || "Blocked time"}.`, closed: { kind: "blocked_hours", label: blocked.reason || "Blocked time" } };
  }

  if (!clientId) {
    const n = req.newClient!;
    const { data: created, error } = await supabase
      .from("clients")
      .insert({ business_id: business.id, first_name: clean(n.firstName), last_name: clean(n.lastName), phone: clean(n.phone), email: clean(n.email)?.toLowerCase() ?? null, sms_opt_in: !!n.smsOptIn && !!clean(n.phone), source: "manual" })
      .select("id")
      .single();
    if (error) return { ok: false, error: `Couldn't add client: ${error.message}` };
    clientId = created.id as string;
  }

  const payload = { ...result.payload, business_id: business.id, client_id: clientId, staff_id: stylist.id, booked_via: "stylist", notes: clean(req.notes), allow_overlap: !!warnings.overlap, outside_hours: !!warnings.outsideHours };
  const { data: booking, error } = inbox ? await createAdminClient().rpc("book_inbox_appointment", {
    p: { ...payload, status: result.depositCents > 0 ? "pending" : "booked" },
    p_thread: inbox.threadId, p_actor: ctx.staff.id, p_request: inbox.requestId,
  }).single<{ appointment_id: string; created: boolean }>() : await supabase.rpc("book_appointment", { p: payload });
  if (error) {
    if (inbox) {
      const saved = await savedInboxBooking(ctx, inbox.threadId, inbox.requestId).catch(() => null);
      if (saved?.appointment_id) return { ok: true, appointmentId: saved.appointment_id };
      return { ok: false, error: error.code === "23P01"
        ? "That opening was taken. Refresh and choose another time."
        : "Couldn’t save this Inbox booking. Check the conversation and try again." };
    }
    if (error.code === "23P01") return { ok: false, error: "That time overlaps another appointment's hands-on time. Pick another time." };
    return { ok: false, error: `Couldn't save: ${error.message}` };
  }

  const resultRow = inbox ? booking as { appointment_id: string; created: boolean } : null;
  const id = resultRow ? resultRow.appointment_id : booking as string;
  if (!resultRow || resultRow.created) await notifyAppointment(business.id, id, "booked_by_stylist");
  if (inbox) revalidatePath("/app/inbox");
  revalidatePath("/app/calendar");
  return { ok: true, appointmentId: id };
}

/**
 * Open start times ("HH:MM", soonest first) for a stylist on a date: inside
 * their hours, clear of booked hands-on time and time off. With services
 * chosen, the whole visit has to fit.
 */
export async function openTimesFor(req: { date: string; staffId?: string | null; serviceIds: string[] }): Promise<{ ok: true; times: string[]; closed: string | null; hours: [string, string] | null } | { ok: false; error: string }> {
  if (!isDateStr(req.date)) return { ok: false, error: "Pick a date." };
  if (!Array.isArray(req.serviceIds) || req.serviceIds.length > 12) return { ok: false, error: "Pick your services again." };
  const ctx = await getContext();
  const no = denied(ctx, "booking.manage");
  if (no) return no;
  const { supabase, business } = ctx;
  const stylist = await pickStylist(ctx, req.staffId);
  if ("error" in stylist) return { ok: false, error: stylist.error };
  let services: ReturnType<typeof toBookable>[] = [];
  if (req.serviceIds.length) {
    const { data: rows, error } = await supabase
      .from("services")
      .select("id,key,name,price_type,price_cents,estimated_hours,active_min,processing_min,finish_min,deposit_category,stage,includes,is_add_on")
      .eq("business_id", business.id)
      .in("id", req.serviceIds);
    if (error) return { ok: false, error: error.message };
    const byId = new Map((rows as ServiceRow[]).map((r) => [r.id, r]));
    services = asDoneBy(req.serviceIds.filter((id) => byId.has(id)).map((id) => toBookable(byId.get(id)!)), stylist);
  }
  const tz = business.timezone;
  const from = zonedToUtc(req.date, 0, tz);
  const to = zonedToUtc(addDays(req.date, 1), 0, tz);
  const [busy, daysOff] = await Promise.all([loadBusyRange(supabase, business.id, stylist.id, from, to), loadDaysOff(supabase, business.id, from, to)]);
  const day = closureForDate(req.date, tz, mergeHolidays(business.holidays), daysOff);
  const hours = hoursFor(stylist, business.business_hours);
  const h = hours[WEEKDAY_KEY[new Date(`${req.date}T12:00:00Z`).getUTCDay()]] ?? null;
  if (day && day.kind !== "blocked_hours") return { ok: true, times: [], closed: day.label, hours: h };
  const times = openTimes({ date: req.date, tz, hours, services, busy, now: new Date(), stepMinutes: bookingSettings(business.booking_settings).stepMinutes });
  return { ok: true, times: times.map(toHHMM), closed: null, hours: h };
}

const WEEKDAY_KEY = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

// ---------------------------------------------------------------------------
// Close out: cancel, no-show, checkout
// ---------------------------------------------------------------------------

type Ctx = Awaited<ReturnType<typeof getContext>>;

async function loadForClose(ctx: Ctx, appointmentId: string) {
  const { supabase, business } = ctx;
  const { data: appt, error } = await supabase
    .from("appointments")
    .select("id,staff_id,status,start_at,client_id,appointment_services(id,sort,price_quoted_cents,services(name))")
    .eq("business_id", business.id)
    .eq("id", appointmentId)
    .single();
  if (error || !appt) return null;
  const { data: pays } = await supabase
    .from("payments")
    .select("amount_cents")
    .eq("appointment_id", appointmentId)
    .eq("kind", "deposit")
    .eq("status", "succeeded");
  const lines = ((appt.appointment_services ?? []) as unknown as { id: string; sort: number; price_quoted_cents: number; services: { name: string } | null }[])
    .sort((x, y) => x.sort - y.sort)
    .map((l) => ({ id: l.id, price_quoted_cents: l.price_quoted_cents, name: l.services?.name ?? "Service" }));
  return {
    staffId: appt.staff_id as string,
    clientId: appt.client_id as string,
    status: appt.status as string,
    start: new Date(appt.start_at),
    lines,
    fullPrice: lines.reduce((s, l) => s + l.price_quoted_cents, 0),
    depositPaid: (pays ?? []).reduce((s, p) => s + p.amount_cents, 0),
  };
}

const OPEN = new Set(["pending", "booked", "confirmed", "checked_in", "in_service"]);
const METHODS = new Set(["cash", "venmo_direct", "cash_app_direct", "zelle", "paypal_me", "apple_cash", "other"]);
const METHOD_LABEL: Record<string, string> = { cash: "cash", venmo_direct: "Venmo", cash_app_direct: "Cash App", zelle: "Zelle", paypal_me: "PayPal", apple_cash: "Apple Cash", other: "other" };

export interface CloseRequest {
  appointmentId: string;
  mode: "cancel" | "no_show";
  reasonKey?: string;
  option: ChargeOption;
  flag: boolean;
  /** Collect what's owed now; otherwise it goes to the client's balance. */
  collect?: { method: string; reference?: string } | null;
  /** Send the client a cancellation notice (default yes, if turned on in Settings › Messages). */
  notifyClient?: boolean;
}

export async function closeAppointment(req: CloseRequest): Promise<{ ok: true } | { ok: false; error: string }> {
  const ctx = await getContext();
  const no = denied(ctx, "booking.change");
  if (no) return no;
  const policy = ctx.business.policy_settings;
  const a = await loadForClose(ctx, req.appointmentId);
  if (!a) return { ok: false, error: "Appointment not found." };
  const mine = await notMine(ctx, a.staffId);
  if (mine) return mine;
  if (!OPEN.has(a.status)) return { ok: false, error: "This appointment is already closed." };
  if (req.collect && !METHODS.has(req.collect.method)) return { ok: false, error: "Pick how the client paid." };

  const reason = req.mode === "cancel" ? policy.stylistInitiatedCancel.reasons.find((r) => r.key === req.reasonKey) : null;
  if (req.mode === "cancel" && !reason) return { ok: false, error: "Pick a reason for cancelling." };

  const defaults = cancelDefaults(req.mode === "no_show" ? { by: "no_show" } : { by: "stylist", reasonKey: reason!.key }, a.start, new Date(), policy);
  let s;
  try {
    s = settleCancel(req.option, a.fullPrice, a.depositPaid, { refundDepositIfNoCharge: defaults.refundDepositIfNoCharge, collectNow: !!req.collect });
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  const flagType = req.mode === "no_show" ? "no_show" : "late_cancel";
  const clientCaused = req.mode === "no_show" || reason!.defaultCharge === "full_if_inside_window_else_none";

  const { error } = await ctx.supabase.rpc("cancel_appointment", {
    p: {
      appointment_id: req.appointmentId,
      status: req.mode === "no_show" ? "no_show" : "cancelled",
      cancelled_by: clientCaused ? "client" : "stylist",
      reason: req.mode === "no_show" ? "No-show" : reason!.label,
      fee_cents: s.fee,
      flag_type: req.flag && policy.flags.createOn.includes(flagType) ? flagType : null,
      collect: req.collect && s.collectNow > 0 ? { method: req.collect.method, amount_cents: s.collectNow, reference: clean(req.collect.reference) } : null,
      balance_cents: s.balance,
      refund_cents: s.refund,
    },
  });
  if (error) return { ok: false, error: error.code === "P0002" ? "This appointment is already closed." : `Couldn't save: ${error.message}` };
  if (req.mode === "cancel" && req.notifyClient !== false) await notifyAppointment(ctx.business.id, req.appointmentId, "cancelled");
  revalidatePath("/app/calendar");
  return { ok: true };
}

export interface RetailLine {
  productId: string;
  qty: number;
  priceCents: number;
}

/** Products that can be sold: retail first, then anything with a price. */
export async function sellableProducts(): Promise<{ id: string; label: string; priceCents: number | null; onHand: number; kind: string; barcode: string | null }[]> {
  const ctx = await getContext();
  const all = await loadProducts(ctx.supabase, ctx.business.id);
  return all
    .filter(sellableProduct)
    .sort((a, b) => Number(b.kind === "retail") - Number(a.kind === "retail"))
    .map((p) => ({ id: p.id, label: salesProductLabel(p), priceCents: p.priceCents, onHand: p.onHand, kind: p.kind, barcode: p.barcode }));
}

/** Checks retail lines against the salon's products; returns the rows for the database or an error. */
async function retailRows(ctx: Ctx, lines: RetailLine[] | undefined): Promise<{ rows: { product_id: string; qty: number; price_cents: number }[]; cents: number; names: { name: string; cents: number }[] } | { error: string }> {
  const list = (lines ?? []).filter((l) => l.qty > 0);
  if (list.length > 30) return { error: "Too many products." };
  if (list.some((l) => !/^[0-9a-f-]{36}$/.test(l.productId) || !Number.isFinite(l.qty) || l.qty > 100 || !Number.isInteger(l.priceCents) || l.priceCents < 0 || l.priceCents > 1_000_000)) return { error: "Check the products: each needs a quantity and price." };
  if (!list.length) return { rows: [], cents: 0, names: [] };
  const { data, error } = await ctx.supabase.from("products").select("id,brand,line,name,price_cents").eq("business_id", ctx.business.id).eq("pos_hidden", false).eq("archived", false).in("id", list.map((l) => l.productId));
  if (error) return { error: error.message };
  const byId = new Map((data ?? []).map((p) => [p.id as string, p]));
  if (list.some((l) => !byId.has(l.productId))) return { error: "A product is no longer in inventory. Refresh and try again." };
  if (!ctx.can("pricing.adjust") && list.some((l) => byId.get(l.productId)!.price_cents != null && l.priceCents < (byId.get(l.productId)!.price_cents as number))) {
    return { error: "Your role can't sell a product below its price. Ask a manager." };
  }
  const rows = list.map((l) => ({ product_id: l.productId, qty: l.qty, price_cents: l.priceCents }));
  const names = list.map((l) => {
    const p = byId.get(l.productId)!;
    return { name: `${l.qty === 1 ? "" : `${l.qty} × `}${lineTitle({ brand: p.brand, line: p.line })} ${p.name}`, cents: Math.round(l.qty * l.priceCents) };
  });
  return { rows, cents: names.reduce((n, x) => n + x.cents, 0), names };
}

export interface CheckoutRequest {
  appointmentId: string;
  prices: { id: string; cents: number }[];
  /** Retail products sold with the visit. */
  retail?: RetailLine[];
  tipCents: number;
  paidCents: number;
  method: string;
  reference?: string;
  /** Part of today's payment taken from a gift card. */
  gift?: { cardId: string; cents: number } | null;
  /** Lines paid with a package visit (priced 0). */
  packageUses?: { lineId: string; packageId: string }[];
  /** Promo code applied at checkout (prices already reduced). */
  promo?: { id: string; cents: number } | null;
  /** Loyalty / referral reward used (prices already reduced). */
  reward?: { id: string; cents: number } | null;
}

export async function checkoutAppointment(req: CheckoutRequest): Promise<{ ok: true } | { ok: false; error: string }> {
  const ctx = await getContext();
  const no = denied(ctx, "checkout");
  if (no) return no;
  const a = await loadForClose(ctx, req.appointmentId);
  if (!a) return { ok: false, error: "Appointment not found." };
  const mine = await notMine(ctx, a.staffId);
  if (mine) return mine;
  if (!OPEN.has(a.status)) return { ok: false, error: "This appointment is already closed." };
  if (req.paidCents > 0 && !METHODS.has(req.method)) return { ok: false, error: "Pick how the client paid." };

  const byId = new Map(req.prices.map((p) => [p.id, p.cents]));
  if (a.lines.some((l) => !byId.has(l.id)) || req.prices.length !== a.lines.length) return { ok: false, error: "Services changed. Refresh and try again." };
  // Package visits: those lines are free today.
  const uses = (req.packageUses ?? []).filter((u) => a.lines.some((l) => l.id === u.lineId) && /^[0-9a-f-]{36}$/.test(u.packageId));
  if (new Set(uses.map((u) => u.lineId)).size !== uses.length) return { ok: false, error: "Use one package visit per service." };
  const free = new Set(uses.map((u) => u.lineId));
  const prices = a.lines.map((l) => (free.has(l.id) ? 0 : byId.get(l.id)!));
  // Without "Lower prices and give discounts", prices can go up but not below the quote
  // (promo codes and rewards the salon set up still apply).
  if (!ctx.can("pricing.adjust")) {
    const floor = a.lines.reduce((n, l) => n + (free.has(l.id) ? 0 : l.price_quoted_cents), 0) - (req.promo?.cents ?? 0) - (req.reward?.cents ?? 0);
    const charged = prices.reduce((n, c) => n + c, 0);
    if (charged < floor) {
      return { ok: false, error: "Your role can't lower prices. Ask a manager, or use a promo code." };
    }
  }
  if (req.paidCents > 0 && req.method === "gift_card") return { ok: false, error: "Enter the gift card code under Gift card." };

  const retail = await retailRows(ctx, req.retail);
  if ("error" in retail) return { ok: false, error: retail.error };

  let t;
  try {
    t = checkoutTotals({ prices, retail: retail.cents, tip: req.tipCents, depositPaid: a.depositPaid, paid: req.paidCents });
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  // Gift card: checked here for a clear message; the database checks again while locking the card.
  const giftCents = req.gift?.cents ?? 0;
  let split;
  try {
    split = splitGift(t, giftCents);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  if (giftCents > 0) {
    const { data: card } = await ctx.supabase.from("gift_cards").select("balance_cents,status").eq("id", req.gift!.cardId).eq("business_id", ctx.business.id).maybeSingle();
    if (!card || card.status !== "active") return { ok: false, error: "Gift card not found." };
    if (card.balance_cents < giftCents) return { ok: false, error: `The gift card only has ${money(card.balance_cents)} left.` };
  }
  if (split.other.amount > 0 && !METHODS.has(req.method)) return { ok: false, error: "Pick how the rest was paid." };

  const { error } = await ctx.supabase.rpc("checkout_appointment", {
    p: {
      appointment_id: req.appointmentId,
      lines: a.lines.map((l, i) => ({ id: l.id, price_cents: prices[i] })),
      tip_cents: t.tip,
      retail: retail.rows,
      package_uses: uses.map((u) => ({ client_package_id: u.packageId, appointment_service_id: u.lineId })),
      gift: giftCents > 0 ? { card_id: req.gift!.cardId, service_cents: split.gift.service, retail_cents: split.gift.retail, tip_cents: split.gift.tip } : null,
      payment: split.other.amount > 0 ? { method: req.method, amount_cents: split.other.amount, tip_cents: split.other.tipPaid, retail_cents: split.other.retailPaid, reference: clean(req.reference) } : null,
      balance_cents: t.balance,
      refund_cents: t.refund,
    },
  });
  if (error) return { ok: false, error: error.code === "P0002" ? (/Gift card/.test(error.message) ? "Gift card not found." : "This appointment is already closed.") : error.code === "22023" ? error.message : `Couldn't save: ${error.message}` };
  if (req.promo && /^[0-9a-f-]{36}$/.test(req.promo.id) && Number.isInteger(req.promo.cents) && req.promo.cents > 0) {
    await ctx.supabase.from("promo_redemptions").upsert({ business_id: ctx.business.id, promo_id: req.promo.id, client_id: a.clientId ?? null, appointment_id: req.appointmentId, discount_cents: req.promo.cents }, { onConflict: "promo_id,appointment_id", ignoreDuplicates: true });
  }
  if (req.reward && /^[0-9a-f-]{36}$/.test(req.reward.id) && Number.isInteger(req.reward.cents) && req.reward.cents > 0) {
    await ctx.supabase.from("client_rewards").update({ redeemed_at: new Date().toISOString(), redeemed_appointment_id: req.appointmentId, redeemed_cents: req.reward.cents }).eq("id", req.reward.id).eq("client_id", a.clientId).is("redeemed_at", null);
  }
  await afterCheckout(ctx.supabase, ctx.business.id, req.appointmentId, a.clientId, todayIn(ctx.business.timezone));
  await notifyAppointment(ctx.business.id, req.appointmentId, "checked_out", {
    lines: [...a.lines.map((l, i) => ({ name: free.has(l.id) ? `${l.name} (package visit)` : l.name, cents: prices[i] })), ...retail.names],
    tip: t.tip,
    depositApplied: t.depositApplied,
    paid: t.paid,
    method: t.paid > 0 ? [giftCents > 0 ? "gift card" : null, split.other.amount > 0 ? (METHOD_LABEL[req.method] ?? null) : null].filter(Boolean).join(" + ") || null : null,
    balance: t.balance,
  });
  revalidatePath("/app/calendar");
  return { ok: true };
}

export async function markDepositReceived(appointmentId: string, amountCents: number, method: string, reference?: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!Number.isInteger(amountCents) || amountCents <= 0) return { ok: false, error: "Enter the deposit amount." };
  if (!METHODS.has(method)) return { ok: false, error: "Pick how the client paid." };
  const ctx = await getContext();
  const no = denied(ctx, "checkout");
  if (no) return no;
  const a = await loadForClose(ctx, appointmentId);
  if (!a) return { ok: false, error: "Appointment not found." };
  const mine = await notMine(ctx, a.staffId);
  if (mine) return mine;
  if (!OPEN.has(a.status)) return { ok: false, error: "This appointment is closed." };
  if (a.depositPaid + amountCents > a.fullPrice) return { ok: false, error: "That's more than the appointment total." };
  const { error } = await ctx.supabase.rpc("mark_deposit_received", { p: { appointment_id: appointmentId, amount_cents: amountCents, method, reference: clean(reference) } });
  if (error) return { ok: false, error: error.message };
  if (a.status === "pending") await notifyAppointment(ctx.business.id, appointmentId, "deposit_received");
  revalidatePath("/app/today");
  revalidatePath("/app/calendar");
  return { ok: true };
}

/** Stylist "Find a time": openings for services matching days / time block / start. */
export async function findTimes(serviceIds: string[], criteria: SearchCriteria, staffId?: string | null): Promise<{ ok: true; openings: Opening[] } | { ok: false; error: string }> {
  if (!Array.isArray(serviceIds) || serviceIds.length === 0 || serviceIds.length > 8) return { ok: false, error: "Pick at least one service." };
  const ctx = await getContext();
  const no = denied(ctx, "booking.manage");
  if (no) return no;
  const { supabase, business } = ctx;
  const { data: rows, error } = await supabase
    .from("services")
    .select("id,key,name,price_type,price_cents,estimated_hours,active_min,processing_min,finish_min,deposit_category,stage,includes,is_add_on")
    .eq("business_id", business.id)
    .eq("archived", false)
    .in("id", serviceIds);
  if (error) return { ok: false, error: error.message };
  const byId = new Map((rows as ServiceRow[]).map((r) => [r.id, r]));
  if (serviceIds.some((id) => !byId.has(id))) return { ok: false, error: "Pick your services again." };
  const services = suggestOrder(serviceIds.map((id) => toBookable(byId.get(id)!)), menu.stages);
  const stylist = await pickStylist(ctx, staffId);
  if ("error" in stylist) return { ok: false, error: stylist.error };

  const tz = business.timezone;
  const today = todayIn(tz);
  const horizonDays = 365;
  const { first, last } = searchWindow(criteria.start, today, horizonDays);
  const from = zonedToUtc(first, 0, tz);
  const to = zonedToUtc(addDays(last, 1), 0, tz);
  const [busy, daysOff] = await Promise.all([loadBusyRange(supabase, business.id, stylist.id, from, to), loadDaysOff(supabase, business.id, from, to)]);
  const rules = mergeHolidays(business.holidays);
  const settings = { ...bookingSettings(business.booking_settings), minNoticeHours: 0 };
  const openings = findOpenings({
    services: asDoneBy(services, stylist),
    criteria,
    today,
    tz,
    hours: hoursFor(stylist, business.business_hours),
    isClosed: (d) => isClosedDay(d, tz, rules, daysOff),
    busy,
    now: new Date(),
    settings,
    horizonDays,
    limit: 30,
    perDay: 6,
  });
  return { ok: true, openings };
}

// ---------------------------------------------------------------------------
// Move (reschedule)
// ---------------------------------------------------------------------------

async function loadForMove(ctx: Ctx, appointmentId: string) {
  const { data, error } = await ctx.supabase
    .from("appointments")
    .select("id,staff_id,status,start_at,end_at,appointment_services(staff_busy_blocks(during))")
    .eq("business_id", ctx.business.id)
    .eq("id", appointmentId)
    .single();
  if (error || !data) return null;
  const busy = ((data.appointment_services ?? []) as unknown as { staff_busy_blocks: { during: string }[] }[])
    .flatMap((l) => l.staff_busy_blocks.map((b) => parseRange(b.during)))
    .map((r) => ({ start: new Date(r.start), end: new Date(r.end) }));
  return { staffId: data.staff_id as string, status: data.status as string, start: new Date(data.start_at), end: new Date(data.end_at), busy };
}

const MOVABLE = new Set(["pending", "booked", "confirmed"]);

async function movableTimes(ctx: Ctx, appt: NonNullable<Awaited<ReturnType<typeof loadForMove>>>, date: string) {
  const tz = ctx.business.timezone;
  const busy = await loadBusyRange(ctx.supabase, ctx.business.id, appt.staffId, zonedToUtc(date, 0, tz), zonedToUtc(addDays(date, 1), 0, tz));
  const stylist = (await stylistsOf(ctx)).find((x) => x.id === appt.staffId);
  return moveStarts({ date, tz, hours: hoursFor(stylist, ctx.business.business_hours), appt, busy, now: new Date(), stepMinutes: bookingSettings(ctx.business.booking_settings).stepMinutes });
}

/** Open start times ("HH:MM") an appointment can move to on a date. */
export async function moveTimes(appointmentId: string, date: string): Promise<{ ok: true; times: string[]; closed: string | null } | { ok: false; error: string }> {
  if (!isDateStr(date)) return { ok: false, error: "Pick a date." };
  const ctx = await getContext();
  const no = denied(ctx, "booking.change");
  if (no) return no;
  const appt = await loadForMove(ctx, appointmentId);
  if (!appt) return { ok: false, error: "Appointment not found." };
  const mine = await notMine(ctx, appt.staffId);
  if (mine) return mine;
  if (!MOVABLE.has(appt.status)) return { ok: false, error: "Only upcoming appointments can be moved." };
  const tz = ctx.business.timezone;
  const daysOff = await loadDaysOff(ctx.supabase, ctx.business.id, zonedToUtc(date, 0, tz), zonedToUtc(addDays(date, 1), 0, tz));
  const day = closureForDate(date, tz, mergeHolidays(ctx.business.holidays), daysOff);
  return { ok: true, times: (await movableTimes(ctx, appt, date)).map(toHHMM), closed: day && day.kind !== "blocked_hours" ? day.label : null };
}

export interface MoveRequest {
  appointmentId: string;
  date: string;
  time: string;
  notifyClient?: boolean;
  confirmClosed?: boolean;
  /** Stylist confirmed moving it outside working hours. */
  confirmOutsideHours?: boolean;
  /** Stylist confirmed a double-booking. */
  confirmOverlap?: boolean;
}

export async function moveAppointment(req: MoveRequest): Promise<BookingResponse> {
  if (!isDateStr(req.date)) return { ok: false, error: "Pick a date." };
  let minutes: number;
  try {
    minutes = parseHHMM(req.time);
  } catch {
    return { ok: false, error: "Pick a start time." };
  }
  const ctx = await getContext();
  const no = denied(ctx, "booking.change");
  if (no) return no;
  const tz = ctx.business.timezone;
  const appt = await loadForMove(ctx, req.appointmentId);
  if (!appt) return { ok: false, error: "Appointment not found." };
  const mine = await notMine(ctx, appt.staffId);
  if (mine) return mine;
  if (!MOVABLE.has(appt.status)) return { ok: false, error: "Only upcoming appointments can be moved." };
  const newStart = zonedToUtc(req.date, minutes, tz);
  // Not one of the open times: allowed outside hours or on top of another booking, once confirmed.
  const warnings: BookingWarnings = {};
  if (!(await movableTimes(ctx, appt, req.date)).includes(minutes)) {
    if (newStart < new Date()) return { ok: false, error: "That time has already passed. Pick another." };
    const length = Math.round((appt.end.getTime() - appt.start.getTime()) / 60_000);
    const stylist = (await stylistsOf(ctx)).find((x) => x.id === appt.staffId);
    const first = stylist?.name.split(" ")[0] ?? "the stylist";
    const off = outsideHours(req.date, minutes, length, hoursFor(stylist, ctx.business.business_hours));
    if (off) warnings.outsideHours = off === "not a working day" ? `${first} doesn't usually work ${formatDay(req.date, { weekday: "long" })}s.` : `This ${off === "starts before opening" ? "starts before" : "runs past"} ${first}'s hours.`;
    const delta = newStart.getTime() - appt.start.getTime();
    const shifted = (appt.busy.length ? appt.busy : [{ start: appt.start, end: appt.end }]).map((b) => ({ start: new Date(b.start.getTime() + delta), end: new Date(b.end.getTime() + delta) }));
    const newEnd = new Date(appt.end.getTime() + delta);
    const sameSpan = (a: { start: Date; end: Date }, b: { start: Date; end: Date }) => a.start.getTime() === b.start.getTime() && a.end.getTime() === b.end.getTime();
    const others = (await loadBusyRange(ctx.supabase, ctx.business.id, appt.staffId, newStart, newEnd)).filter((b) => !appt.busy.some((m) => sameSpan(m, b)));
    const hits = collisions(shifted, others);
    if (hits.length) warnings.overlap = `Overlaps ${first}'s other booked time (${hits.map((h) => formatTimeRange(h.start, h.end, tz)).join(", ")}).`;
    if (!warnings.outsideHours && !warnings.overlap) return { ok: false, error: "That time isn't open anymore. Pick another." };
    const unconfirmed: BookingWarnings = {
      ...(warnings.outsideHours && !req.confirmOutsideHours ? { outsideHours: warnings.outsideHours } : {}),
      ...(warnings.overlap && !req.confirmOverlap ? { overlap: warnings.overlap } : {}),
    };
    if (Object.keys(unconfirmed).length) return { ok: false, error: "Please confirm.", confirm: unconfirmed };
    if (!ctx.can("booking.override")) return { ok: false, error: "Your access only allows moving to an open time." };
  }

  if (!req.confirmClosed) {
    const newEnd = new Date(newStart.getTime() + (appt.end.getTime() - appt.start.getTime()));
    const daysOff = await loadDaysOff(ctx.supabase, ctx.business.id, newStart, newEnd);
    const day = closureForDate(req.date, tz, mergeHolidays(ctx.business.holidays), daysOff);
    const blocked = blockedDuring(newStart, newEnd, daysOff);
    if (day && day.kind !== "blocked_hours") return { ok: false, error: `The salon is scheduled to be closed: ${day.label}.`, closed: day };
    if (blocked) return { ok: false, error: `That time is blocked: ${blocked.reason || "Blocked time"}.`, closed: { kind: "blocked_hours", label: blocked.reason || "Blocked time" } };
  }

  const { error } = await ctx.supabase.rpc("move_appointment", { p: { appointment_id: req.appointmentId, new_start: newStart.toISOString(), allow_overlap: !!warnings.overlap, outside_hours: !!warnings.outsideHours } });
  if (error) {
    if (error.code === "23P01") return { ok: false, error: "That time overlaps another appointment. Pick another." };
    if (error.code === "P0002") return { ok: false, error: "Only upcoming appointments can be moved." };
    return { ok: false, error: `Couldn't move: ${error.message}` };
  }
  if (req.notifyClient !== false) await notifyAppointment(ctx.business.id, req.appointmentId, "moved");
  revalidatePath("/app/calendar");
  revalidatePath("/app/today");
  return { ok: true, appointmentId: req.appointmentId };
}

/** Look up a gift card by code at checkout or a sale. */
export async function lookupGiftCard(code: string): Promise<{ ok: true; card: { id: string; code: string; balanceCents: number } } | { ok: false; error: string }> {
  const ctx = await getContext();
  if (!ctx.can("checkout") && !ctx.can("sell")) return { ok: false, error: "Your role doesn't allow this." };
  const card = await findGiftCard(ctx.supabase, ctx.business.id, code, todayIn(ctx.business.timezone));
  if (!card) {
    const read = parseCardInput(code);
    return { ok: false, error: !read.ok && /credit|swipe/.test(read.error) ? read.error : "No gift card with that code or card number." };
  }
  if (!card.usable) return { ok: false, error: card.why! };
  return { ok: true, card: { id: card.id, code: card.cardNumber ? lastFour(card.cardNumber) : card.code, balanceCents: card.balanceCents } };
}

/** The client's packages that can pay for services today. */
export async function packagesForCheckout(appointmentId: string): Promise<ClientPackageInfo[]> {
  const ctx = await getContext();
  if (!ctx.can("checkout") || !/^[0-9a-f-]{36}$/.test(appointmentId)) return [];
  const { data: a } = await ctx.supabase.from("appointments").select("client_id").eq("id", appointmentId).eq("business_id", ctx.business.id).maybeSingle();
  if (!a) return [];
  return usablePackages(ctx.supabase, ctx.business.id, a.client_id, todayIn(ctx.business.timezone));
}

/** Check a promo code at checkout; returns the discount for each service line. */
export async function promoForCheckout(appointmentId: string, code: string, lines: { id: string; serviceId: string; cents: number }[]): Promise<{ ok: true; promoId: string; code: string; label: string; off: Record<string, number>; total: number } | { ok: false; error: string }> {
  const ctx = await getContext();
  const no = denied(ctx, "checkout");
  if (no) return no;
  const a = await loadForClose(ctx, appointmentId);
  if (!a) return { ok: false, error: "Appointment not found." };
  const mine = lines.filter((l) => a.lines.some((x) => x.id === l.id) && Number.isInteger(l.cents) && l.cents >= 0);
  const r = await checkPromo(ctx.supabase, ctx.business.id, code, { clientId: a.clientId ?? null, date: todayIn(ctx.business.timezone), lines: mine.map((l) => ({ serviceId: l.serviceId, cents: l.cents })), ignoreAppointment: appointmentId });
  if (!r.ok) return r;
  return { ok: true, promoId: r.promo.id, code: r.promo.code, label: r.promo.description ?? promoLabel(r.promo), off: Object.fromEntries(mine.map((l, i) => [l.id, r.perLine[i]])), total: r.total };
}

/** Loyalty and referral rewards the client can use at this checkout. */
export async function rewardsForCheckout(appointmentId: string): Promise<Reward[]> {
  const ctx = await getContext();
  if (!ctx.can("checkout") || !/^[0-9a-f-]{36}$/.test(appointmentId)) return [];
  const { data: a } = await ctx.supabase.from("appointments").select("client_id").eq("id", appointmentId).eq("business_id", ctx.business.id).maybeSingle();
  return a ? availableRewards(ctx.supabase, ctx.business.id, a.client_id, todayIn(ctx.business.timezone)) : [];
}
