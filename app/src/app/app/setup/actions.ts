"use server";

import { revalidatePath } from "next/cache";
import { getContext, type Ctx } from "@/lib/context";
import { recordAudit } from "@/lib/audit/audit";
import { ALL_FEATURES, cleanFeatures, isFeature, withRequirements, type Feature, type SetupProfile } from "@/lib/features/catalog";
import { setupFacts } from "@/lib/features/facts";
import { canOpenBooking, outstanding } from "@/lib/features/readiness";
import { addLocation, ensureGroup } from "@/lib/locations/server";
import { cleanWeeklyHours } from "@/lib/schedule/weekly";
import { ensureOnboarding, loadOnboarding, logSetupEvent, saveOnboarding } from "@/lib/setup/onboarding";
import { isStep, markDone, nextStep, type StepKey } from "@/lib/setup/steps";
import { createAdminClient } from "@/lib/supabase/admin";
import { TIMEZONES } from "@/lib/platform/salons";
import { cleanWalkinSettings } from "@/lib/walkins/engine";

type Result = { ok: true; message?: string; next?: StepKey } | { ok: false; error: string };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ROLES = new Set(["manager", "stylist", "front_desk", "renter"]);

async function owner(): Promise<Ctx | null> {
  const ctx = await getContext();
  return ctx.staff.role === "owner" ? ctx : null;
}
const NOT_OWNER = { ok: false as const, error: "Only the salon's owner runs setup." };

function done() {
  revalidatePath("/app", "layout");
}

/** The salon's own feature choices with some changed. */
async function setFeatures(ctx: Ctx, change: Partial<Record<Feature, boolean>>, action = "features.changed") {
  const db = createAdminClient();
  const before = cleanFeatures(ctx.business.features) ?? {};
  const current = Object.fromEntries(ALL_FEATURES.map((k) => [k, ctx.features.has(k)])) as Record<Feature, boolean>;
  const after = { ...current, ...change };
  const { error } = await db.from("businesses").update({ features: after }).eq("id", ctx.business.id);
  if (error) throw new Error(error.message);
  await recordAudit(db, { businessId: ctx.business.id, actorStaffId: ctx.staff.id, actorUserId: ctx.user.id, action, subjectType: "business", subjectId: ctx.business.id, before, after });
}

/** Move to a step (back, forward, or one picked from the list). */
export async function goToStep(step: string): Promise<Result> {
  const ctx = await owner();
  if (!ctx) return NOT_OWNER;
  if (!isStep(step)) return { ok: false, error: "That step doesn't exist." };
  const db = createAdminClient();
  await ensureOnboarding(db, ctx.business.id, { userId: ctx.user.id });
  await saveOnboarding(db, ctx.business.id, { step }, ctx.user.id);
  return { ok: true, next: step };
}

/** Finish (or skip) a step and go on to the next. */
export async function completeStep(step: string, skipped = false): Promise<Result> {
  const ctx = await owner();
  if (!ctx) return NOT_OWNER;
  if (!isStep(step)) return { ok: false, error: "That step doesn't exist." };
  const db = createAdminClient();
  const ob = await ensureOnboarding(db, ctx.business.id, { userId: ctx.user.id });
  const draft = markDone(ob.draft, step, skipped);
  const next = nextStep(draft, step);
  await saveOnboarding(db, ctx.business.id, { step: next, draft }, ctx.user.id);
  await logSetupEvent(db, ctx.business.id, skipped ? "skipped" : "step_done", step);
  return { ok: true, next };
}

/** The owner has seen setup: it won't open by itself again. */
export async function markSetupSeen(): Promise<void> {
  const ctx = await owner();
  if (!ctx) return;
  const db = createAdminClient();
  const ob = await loadOnboarding(db, ctx.business.id);
  if (!ob || ob.draft.seen) return;
  await saveOnboarding(db, ctx.business.id, { draft: { ...ob.draft, seen: true } }, ctx.user.id);
  await logSetupEvent(db, ctx.business.id, "opened", ob.step);
}

/** Step 1: what kind of salon, and the features to start with. */
export async function chooseBusinessType(input: { profile: string; features: string[]; teamOptIn: boolean }): Promise<Result> {
  const ctx = await owner();
  if (!ctx) return NOT_OWNER;
  const profile = input.profile as SetupProfile;
  if (!["solo", "team", "multi"].includes(profile)) return { ok: false, error: "Pick the kind of business." };
  const db = createAdminClient();
  const ob = await ensureOnboarding(db, ctx.business.id, { userId: ctx.user.id });
  const on = withRequirements(input.features.filter(isFeature));
  if (profile !== "solo" || input.teamOptIn) on.add("team");
  if (profile === "multi") on.add("locations");
  // A new salon's public booking waits for the launch step.
  const hold = !!ob.draft.newSalon && !ob.launchedAt;
  const map = Object.fromEntries(ALL_FEATURES.map((k) => [k, k === "online_booking" && hold ? false : on.has(k)])) as Record<Feature, boolean>;
  const before = cleanFeatures(ctx.business.features) ?? {};
  const { error } = await db.from("businesses").update({ setup_profile: profile, features: map }).eq("id", ctx.business.id);
  if (error) return { ok: false, error: "Couldn't save. Try again." };
  await recordAudit(db, { businessId: ctx.business.id, actorStaffId: ctx.staff.id, actorUserId: ctx.user.id, action: "features.changed", subjectType: "business", subjectId: ctx.business.id, before, after: map, reason: "Setup" });
  const draft = markDone({ ...ob.draft, profile, teamOptIn: profile === "solo" ? input.teamOptIn || undefined : undefined, wantsBooking: on.has("online_booking") }, "type");
  const next = nextStep(draft, "type");
  await saveOnboarding(db, ctx.business.id, { step: next, draft }, ctx.user.id);
  await logSetupEvent(db, ctx.business.id, "step_done", "type");
  done();
  return { ok: true, next };
}

export async function saveTimezone(tz: string): Promise<Result> {
  const ctx = await owner();
  if (!ctx) return NOT_OWNER;
  if (!TIMEZONES.some((z) => z[0] === tz)) return { ok: false, error: "Pick a time zone." };
  const { error } = await createAdminClient().from("businesses").update({ timezone: tz }).eq("id", ctx.business.id);
  if (error) return { ok: false, error: "Couldn't save. Try again." };
  done();
  return { ok: true, message: "Saved" };
}

/** The salon's weekly opening hours (also on Settings → Schedule). */
export async function saveWeeklyHours(raw: unknown): Promise<Result> {
  const ctx = await getContext();
  if (!ctx.can("settings.schedule")) return { ok: false, error: "Your role doesn't allow this. Ask the salon owner." };
  const r = cleanWeeklyHours(raw);
  if (!r.ok) return r;
  const db = createAdminClient();
  const { error } = await db.from("businesses").update({ business_hours: r.hours }).eq("id", ctx.business.id);
  if (error) return { ok: false, error: "Couldn't save. Try again." };
  await recordAudit(db, { businessId: ctx.business.id, actorStaffId: ctx.staff.id, actorUserId: ctx.user.id, action: "schedule.hours_changed", subjectType: "business", subjectId: ctx.business.id, before: { hours: ctx.business.business_hours }, after: { hours: r.hours } });
  done();
  return { ok: true, message: "Hours saved" };
}

/** Appointments, walk-ins, or both. */
export async function saveOperations(mode: "appointments" | "walkins" | "mixed"): Promise<Result> {
  const ctx = await owner();
  if (!ctx) return NOT_OWNER;
  if (!["appointments", "walkins", "mixed"].includes(mode)) return { ok: false, error: "Pick how clients come in." };
  const db = createAdminClient();
  const { data: b } = await db.from("businesses").select("walkin_settings").eq("id", ctx.business.id).single();
  const settings = { ...cleanWalkinSettings(b?.walkin_settings), mode: mode === "appointments" ? "off" : mode === "walkins" ? "only" : "both" };
  if (mode !== "appointments") settings.joinOnline = true;
  const { error } = await db.from("businesses").update({ walkin_settings: settings }).eq("id", ctx.business.id);
  if (error) return { ok: false, error: "Couldn't save. Try again." };
  await setFeatures(ctx, { walkins: mode !== "appointments" });
  done();
  return { ok: true, message: "Saved" };
}

/** Who takes appointments. An owner who doesn't can leave bookings to someone else. */
export async function setTakesAppointments(staffId: string, bookable: boolean): Promise<Result> {
  const ctx = await owner();
  if (!ctx) return NOT_OWNER;
  const { error } = await createAdminClient().from("staff").update({ bookable }).eq("business_id", ctx.business.id).eq("id", staffId);
  if (error) return { ok: false, error: "Couldn't save. Try again." };
  done();
  return { ok: true };
}

/** Invite a team member. Inviting the same email again changes nothing. */
export async function inviteFromSetup(input: { name: string; email: string; role: string; serviceIds: string[] | null }): Promise<Result> {
  const ctx = await owner();
  if (!ctx) return NOT_OWNER;
  const name = input.name.replace(/\s+/g, " ").trim().slice(0, 80);
  const email = input.email.trim().toLowerCase().slice(0, 200);
  if (!name) return { ok: false, error: "Enter their name." };
  if (!EMAIL.test(email)) return { ok: false, error: "Enter a valid email; it's how they sign in." };
  if (!ROLES.has(input.role)) return { ok: false, error: "Pick a role." };
  const db = createAdminClient();
  const ob = await ensureOnboarding(db, ctx.business.id, { userId: ctx.user.id });
  const { data: existing } = await db.from("staff").select("id").eq("business_id", ctx.business.id).ilike("email", email).limit(1);
  if (existing?.length || ob.invited.includes(email)) {
    if (!ob.invited.includes(email)) await saveOnboarding(db, ctx.business.id, { invited: [...ob.invited, email] }, ctx.user.id);
    return { ok: true, message: `${name} is already on the team.` };
  }
  let serviceIds: string[] | null = null;
  if (input.serviceIds?.length) {
    const { data: svc } = await db.from("services").select("id").eq("business_id", ctx.business.id).in("id", input.serviceIds);
    serviceIds = (svc ?? []).map((r) => r.id as string);
  }
  const { error } = await db.from("staff").insert({
    business_id: ctx.business.id, display_name: name, email, role: input.role, invited_at: new Date().toISOString(),
    bookable: input.role !== "front_desk", service_ids: serviceIds,
  });
  if (error) return { ok: false, error: "Couldn't add them. Try again." };
  await saveOnboarding(db, ctx.business.id, { invited: [...ob.invited, email] }, ctx.user.id);
  await recordAudit(db, { businessId: ctx.business.id, actorStaffId: ctx.staff.id, actorUserId: ctx.user.id, action: "team.invited", subjectType: "staff", subjectId: email, after: { name, role: input.role }, reason: "Setup" });
  done();
  return { ok: true, message: `${name} can sign in with ${email}.` };
}

/**
 * Several locations: start the organization with this salon's features as the
 * shared default, then add a location (once per name, so a retry doesn't make two).
 */
export async function addLocationFromSetup(input: { name: string; street: string; city: string; state: string; zip: string; phone: string }): Promise<Result> {
  const ctx = await owner();
  if (!ctx) return NOT_OWNER;
  const name = input.name.replace(/\s+/g, " ").trim().slice(0, 80);
  if (!name) return { ok: false, error: "Name the location." };
  const db = createAdminClient();
  const ob = await ensureOnboarding(db, ctx.business.id, { userId: ctx.user.id });
  if (ob.draft.locations?.[name.toLowerCase()]) return { ok: true, message: `${name} is already added.` };
  const t = (v: string, n: number) => v.replace(/\s+/g, " ").trim().slice(0, n) || null;
  const groupId = await ensureGroup(db, ctx.business.id, ctx.user.id);
  // Shared defaults: what this salon uses now. This salon then simply follows them.
  const shared = Object.fromEntries(ALL_FEATURES.map((k) => [k, ctx.features.has(k)]));
  await db.from("salon_groups").update({ feature_defaults: shared }).eq("id", groupId);
  await db.from("businesses").update({ features: {} }).eq("id", ctx.business.id);
  let id: string;
  try {
    ({ id } = await addLocation(ctx.business.id, { id: ctx.user.id, email: ctx.user.email ?? "", name: ctx.staff.display_name, phone: null }, { name, street: t(input.street, 120), city: t(input.city, 80), state: t(input.state, 40), zip: t(input.zip, 12), phone: t(input.phone, 40) }));
  } catch {
    return { ok: false, error: "Couldn't add the location. Try again." };
  }
  await saveOnboarding(db, ctx.business.id, { draft: { ...ob.draft, locations: { ...(ob.draft.locations ?? {}), [name.toLowerCase()]: id } } }, ctx.user.id);
  await recordAudit(db, { businessId: ctx.business.id, actorStaffId: ctx.staff.id, actorUserId: ctx.user.id, action: "locations.created", subjectType: "business", subjectId: id, after: { name }, reason: "Setup" });
  done();
  return { ok: true, message: `${name} added. Switch to it to review its hours and team.` };
}

/** Step 5: deposits and reminders. */
export async function saveClientChoices(input: { deposits: boolean; reminders: boolean; waitlist: boolean }): Promise<Result> {
  const ctx = await owner();
  if (!ctx) return NOT_OWNER;
  await setFeatures(ctx, { deposits: !!input.deposits, reminders: !!input.reminders, waitlist: !!input.waitlist });
  done();
  return { ok: true, message: "Saved" };
}

/** Finish setup: the wizard stops opening and the Resume link goes away. */
export async function finishSetup(): Promise<Result> {
  const ctx = await owner();
  if (!ctx) return NOT_OWNER;
  const db = createAdminClient();
  const ob = await ensureOnboarding(db, ctx.business.id, { userId: ctx.user.id });
  if (ob.completedAt) return { ok: true, message: "Setup is finished." };
  await saveOnboarding(db, ctx.business.id, { draft: markDone(ob.draft, "review"), completed: true }, ctx.user.id);
  await logSetupEvent(db, ctx.business.id, "completed", "review");
  done();
  return { ok: true, message: "Setup is finished. You can come back any time from Settings → Features." };
}

/** Publish online booking, once it has what it needs. */
export async function launchOnlineBooking(): Promise<Result> {
  const ctx = await owner();
  if (!ctx) return NOT_OWNER;
  const db = createAdminClient();
  const { data: b } = await db.from("businesses").select("status,group_id").eq("id", ctx.business.id).single();
  if (b?.status !== "approved") return { ok: false, error: "Your salon is waiting for approval. Booking can open once it's approved." };
  const facts = await setupFacts(db, ctx.business.id);
  const wanted = new Set(ctx.features);
  wanted.add("online_booking");
  if (!canOpenBooking(wanted, facts)) {
    const left = outstanding(["online_booking"], facts).map((r) => r.label.toLowerCase());
    return { ok: false, error: `Before booking opens: ${left.join(", ")}.` };
  }
  await setFeatures(ctx, { online_booking: true }, "booking.published");
  const ob = await ensureOnboarding(db, ctx.business.id, { userId: ctx.user.id });
  if (!ob.launchedAt) await saveOnboarding(db, ctx.business.id, { launched: true }, ctx.user.id);
  await logSetupEvent(db, ctx.business.id, "launched", "review");
  done();
  return { ok: true, message: "Online booking is open. Share your salon link!" };
}
