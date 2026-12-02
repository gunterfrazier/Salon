"use server";

import { revalidatePath } from "next/cache";
import { getContext } from "@/lib/context";
import { recordAudit } from "@/lib/audit/audit";
import { ALL_FEATURES, cleanFeatures, isFeature, resolveFeatures, withRequirements, type Feature } from "@/lib/features/catalog";
import { createAdminClient } from "@/lib/supabase/admin";

type Result = { ok: true; message: string } | { ok: false; error: string };

/**
 * Turn features on or off, for this salon or (for an organization) as the
 * default for every location. Turning one on turns on what it needs. Turning
 * one off keeps all its data, and turning it back on brings everything back.
 */
export async function saveFeatures(input: { scope: "salon" | "group"; on: string[] }): Promise<Result> {
  const ctx = await getContext();
  if (ctx.staff.role !== "owner") return { ok: false, error: "Only the salon's owner chooses features." };
  const on = withRequirements(input.on.filter(isFeature));
  const map = Object.fromEntries(ALL_FEATURES.map((k) => [k, on.has(k)])) as Record<Feature, boolean>;
  const db = createAdminClient();

  if (input.scope === "group") {
    if (!ctx.business.group_id) return { ok: false, error: "This salon isn't part of an organization with several locations." };
    const { data: g } = await db.from("salon_groups").select("feature_defaults").eq("id", ctx.business.group_id).single();
    const { error } = await db.from("salon_groups").update({ feature_defaults: map }).eq("id", ctx.business.group_id);
    if (error) return { ok: false, error: "Couldn't save. Try again." };
    await recordAudit(db, { businessId: ctx.business.id, actorStaffId: ctx.staff.id, actorUserId: ctx.user.id, action: "features.group_changed", subjectType: "salon_group", subjectId: ctx.business.group_id, before: cleanFeatures(g?.feature_defaults) ?? {}, after: map });
  } else {
    const before = cleanFeatures(ctx.business.features) ?? {};
    // A location only keeps the choices that differ from its organization's defaults.
    let own: Partial<Record<Feature, boolean>> = map;
    if (ctx.business.group_id) {
      const { data: g } = await db.from("salon_groups").select("feature_defaults").eq("id", ctx.business.group_id).single();
      const defaults = resolveFeatures(g?.feature_defaults ?? null, null);
      own = Object.fromEntries(Object.entries(map).filter(([k, v]) => defaults.has(k as Feature) !== v));
    }
    const { error } = await db.from("businesses").update({ features: own }).eq("id", ctx.business.id);
    if (error) return { ok: false, error: "Couldn't save. Try again." };
    await recordAudit(db, { businessId: ctx.business.id, actorStaffId: ctx.staff.id, actorUserId: ctx.user.id, action: "features.changed", subjectType: "business", subjectId: ctx.business.id, before, after: own });
  }
  revalidatePath("/app", "layout");
  return { ok: true, message: input.scope === "group" ? "Saved for every location" : "Saved" };
}

/** A location goes back to its organization's defaults. */
export async function followGroupDefaults(): Promise<Result> {
  const ctx = await getContext();
  if (ctx.staff.role !== "owner") return { ok: false, error: "Only the salon's owner chooses features." };
  if (!ctx.business.group_id) return { ok: false, error: "This salon isn't part of an organization." };
  const db = createAdminClient();
  const { error } = await db.from("businesses").update({ features: {} }).eq("id", ctx.business.id);
  if (error) return { ok: false, error: "Couldn't save. Try again." };
  await recordAudit(db, { businessId: ctx.business.id, actorStaffId: ctx.staff.id, actorUserId: ctx.user.id, action: "features.changed", subjectType: "business", subjectId: ctx.business.id, before: cleanFeatures(ctx.business.features) ?? {}, after: {} });
  revalidatePath("/app", "layout");
  return { ok: true, message: "This location now follows the organization's choices" };
}
