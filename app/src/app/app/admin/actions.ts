"use server";

import { revalidatePath } from "next/cache";
import { getContext } from "@/lib/context";
import { audit, hqActor, type HqStaff } from "@/lib/hq/auth";
import { createSalonFromApplication, isPlatformAdmin, type Application } from "@/lib/platform/salons";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadRollout, type RolloutKey } from "@/lib/rollout";

type Result = { ok: true; slug?: string } | { ok: false; error: string };

/**
 * A signed-in HQ employee (Support or Owner, with two-step sign-in), or an app
 * owner on the old Platform page. HQ changes are written to the audit log.
 */
async function admin(): Promise<{ email: string; businessId: string | null; hq: HqStaff | null } | null> {
  const hq = await hqActor(["support"]);
  if (hq) return { email: hq.email, businessId: null, hq };
  const ctx = await getContext();
  return isPlatformAdmin(ctx.user.email) ? { email: ctx.user.email!, businessId: ctx.business.id, hq: null } : null;
}

async function log(ctx: { hq: HqStaff | null }, action: string, target: { type: string; id: string }, detail: Record<string, unknown> = {}) {
  if (ctx.hq) await audit(ctx.hq, action, target, detail);
  revalidatePath("/hq", "layout");
}

export async function approveApplication(id: string): Promise<Result> {
  const ctx = await admin();
  if (!ctx) return { ok: false, error: "Only platform admins can do this." };
  const db = createAdminClient();
  const { data: app } = await db.from("salon_applications").select("*").eq("id", id).eq("status", "pending").maybeSingle();
  if (!app) return { ok: false, error: "That request was already handled." };
  // Claim it first so two clicks can't create two salons.
  const { data: claimed } = await db.from("salon_applications").update({ status: "approved", decided_at: new Date().toISOString(), decided_by: ctx.email }).eq("id", id).eq("status", "pending").select("id");
  if (!claimed?.length) return { ok: false, error: "That request was already handled." };
  try {
    // A stylist's own business already exists (they use it while waiting): just open its booking page.
    if (app.kind === "solo" && app.business_id) {
      const { data: biz, error } = await db.from("businesses").update({ status: "approved" }).eq("id", app.business_id).select("slug").single();
      if (error) throw new Error(error.message);
      revalidatePath("/app/admin");
      await log(ctx, "salon.approve", { type: "application", id }, {});
      return { ok: true, slug: biz.slug as string };
    }
    const salon = await createSalonFromApplication(db, app as Application);
    await db.from("salon_applications").update({ business_id: salon.id }).eq("id", id);
    revalidatePath("/app/admin");
    await log(ctx, "salon.approve", { type: "application", id }, {});
    return { ok: true, slug: salon.slug };
  } catch (e) {
    await db.from("salon_applications").update({ status: "pending", decided_at: null, decided_by: null }).eq("id", id);
    return { ok: false, error: (e as Error).message };
  }
}

export async function declineApplication(id: string, note: string): Promise<Result> {
  const ctx = await admin();
  if (!ctx) return { ok: false, error: "Only platform admins can do this." };
  const { error } = await createAdminClient()
    .from("salon_applications")
    .update({ status: "declined", decided_at: new Date().toISOString(), decided_by: ctx.email, decision_note: note.trim().slice(0, 500) || null })
    .eq("id", id)
    .eq("status", "pending");
  if (error) return { ok: false, error: error.message };
  revalidatePath("/app/admin");
  await log(ctx, "salon.decline", { type: "application", id }, { note: note.trim().slice(0, 500) });
  return { ok: true };
}

/** Suspend (hide and stop booking) or restore a salon. */
export async function setSalonStatus(businessId: string, status: "approved" | "suspended"): Promise<Result> {
  const ctx = await admin();
  if (!ctx) return { ok: false, error: "Only platform admins can do this." };
  if (businessId === ctx.businessId && status === "suspended") return { ok: false, error: "You can't suspend your own salon here." };
  const { error } = await createAdminClient().from("businesses").update({ status }).eq("id", businessId);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/app/admin");
  await log(ctx, "salon.status", { type: "business", id: businessId }, { status });
  return { ok: true };
}

const ROLLOUT_KEYS = ["onboarding_wizard", "guest_booking_layout"] as const;
const isKey = (k: string): k is RolloutKey => (ROLLOUT_KEYS as readonly string[]).includes(k);

/**
 * Turn an experience off, on for pilot salons, or on for everyone. Turning it
 * off keeps everything salons already set up; turning it back on restores it.
 */
export async function setRollout(key: string, mode: string, newSalons: boolean): Promise<Result> {
  const ctx = await admin();
  if (!ctx) return { ok: false, error: "Only platform admins can do this." };
  if (!isKey(key) || !["off", "pilot", "all"].includes(mode)) return { ok: false, error: "That isn't a rollout setting." };
  const db = createAdminClient();
  const now = await loadRollout(key, db);
  const { error } = await db.from("platform_rollout").upsert({ key, mode, new_salons: !!newSalons, pilot_business_ids: now.pilot, updated_by: ctx.email, updated_at: new Date().toISOString() });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/app/admin");
  await log(ctx, "rollout.set", { type: "rollout", id: key }, { mode, newSalons });
  return { ok: true };
}

/** Add a salon to a pilot, or take it out. */
export async function setPilotSalon(key: string, businessId: string, on: boolean): Promise<Result> {
  const ctx = await admin();
  if (!ctx) return { ok: false, error: "Only platform admins can do this." };
  if (!isKey(key)) return { ok: false, error: "That isn't a rollout setting." };
  const db = createAdminClient();
  const { data: b } = await db.from("businesses").select("id").eq("id", businessId).maybeSingle();
  if (!b) return { ok: false, error: "That salon wasn't found." };
  const now = await loadRollout(key, db);
  const pilot = on ? [...new Set([...now.pilot, businessId])] : now.pilot.filter((id) => id !== businessId);
  const { error } = await db.from("platform_rollout").upsert({ key, mode: now.mode, new_salons: now.newSalons, pilot_business_ids: pilot, updated_by: ctx.email, updated_at: new Date().toISOString() });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/app/admin");
  await log(ctx, "rollout.pilot", { type: "rollout", id: key }, { businessId, on });
  return { ok: true };
}

/**
 * Fill a test salon with sample data for every feature, or rebuild it around
 * today. The salon's own records stay; sample clients never get messages.
 */
export async function refreshDemo(businessId: string): Promise<Result> {
  const ctx = await admin();
  if (!ctx) return { ok: false, error: "Only platform admins can do this." };
  const db = createAdminClient();
  const { error } = await db.rpc("seed_demo_salon", { p_business: businessId });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/app", "layout");
  await log(ctx, "demo.refresh", { type: "business", id: businessId }, {});
  return { ok: true };
}

/** Take the sample data out of a demo salon, leaving its own records. */
export async function removeDemo(businessId: string): Promise<Result> {
  const ctx = await admin();
  if (!ctx) return { ok: false, error: "Only platform admins can do this." };
  const { error } = await createAdminClient().rpc("clear_demo_salon", { p_business: businessId });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/app", "layout");
  await log(ctx, "demo.remove", { type: "business", id: businessId }, {});
  return { ok: true };
}
