"use server";

import { revalidatePath } from "next/cache";
import { featureOff, getContext } from "@/lib/context";
import { addLocation, ensureGroup, loadGroup, ownedSalons } from "@/lib/locations/server";
import { recordAudit } from "@/lib/audit/audit";
import { cleanEntity, entitiesFor } from "@/lib/legal/entities";
import { createAdminClient } from "@/lib/supabase/admin";

type Result = { ok: true; message?: string } | { ok: false; error: string };

async function owner() {
  const ctx = await getContext();
  if (featureOff(ctx, "locations")) return null;
  if (ctx.staff.role !== "owner") return null;
  return ctx;
}

const text = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max) || null;

/** Name the group of locations (shown in the switcher). */
export async function renameGroup(name: string): Promise<Result> {
  const ctx = await owner();
  if (!ctx) return { ok: false, error: "Only the salon's owner manages locations." };
  const n = text(name, 80);
  if (!n) return { ok: false, error: "Type a name." };
  const db = createAdminClient();
  const id = await ensureGroup(db, ctx.business.id, ctx.user.id, n);
  const { error } = await db.from("salon_groups").update({ name: n }).eq("id", id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/app", "layout");
  return { ok: true };
}

/** A new location, starting from this salon's settings and menu. */
export async function createLocation(input: { name: string; street: string; city: string; state: string; zip: string; phone: string }): Promise<Result & { id?: string }> {
  const ctx = await owner();
  if (!ctx) return { ok: false, error: "Only the salon's owner adds locations." };
  const name = text(input.name, 80);
  if (!name) return { ok: false, error: "Give the new location a name, e.g. “Intensity Salon – Hoover”." };
  const { data: me } = await ctx.supabase.from("staff").select("display_name,phone").eq("id", ctx.staff.id).single();
  try {
    const r = await addLocation(ctx.business.id, { id: ctx.user.id, email: ctx.user.email ?? "", name: (me?.display_name as string) ?? "Owner", phone: (me?.phone as string | null) ?? null }, {
      name, street: text(input.street, 120), city: text(input.city, 80), state: text(input.state, 2)?.toUpperCase() ?? null, zip: text(input.zip, 10), phone: text(input.phone, 30),
    });
    revalidatePath("/app", "layout");
    return { ok: true, id: r.id, message: `${name} is ready. Switch to it to add its team and hours.` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't add the location." };
  }
}

/** Link another salon you own into this group, or take one out. */
export async function setLinked(businessId: string, linked: boolean): Promise<Result> {
  const ctx = await owner();
  if (!ctx) return { ok: false, error: "Only the salon's owner manages locations." };
  const db = createAdminClient();
  const mine = await ownedSalons(db, ctx.user.id);
  if (!mine.some((s) => s.id === businessId)) return { ok: false, error: "You can only link salons you own." };
  if (linked) {
    const id = await ensureGroup(db, ctx.business.id, ctx.user.id);
    const { error } = await db.from("businesses").update({ group_id: id }).eq("id", businessId);
    if (error) return { ok: false, error: error.message };
  } else {
    const g = await loadGroup(db, ctx.business.id);
    if (!g?.members.includes(businessId)) return { ok: true };
    const { error } = await db.from("businesses").update({ group_id: null }).eq("id", businessId);
    if (error) return { ok: false, error: error.message };
  }
  revalidatePath("/app", "layout");
  return { ok: true };
}

/** Add a legal entity (the business that owns a location's money) to this group, or to this salon when it has no group. */
export async function createEntity(input: { name: string; type: string; state: string }): Promise<Result & { id?: string }> {
  const ctx = await owner();
  if (!ctx) return { ok: false, error: "Only the salon's owner manages business entities." };
  const c = cleanEntity(input);
  if (!c.ok) return c;
  const db = createAdminClient();
  const { groupId, entities } = await entitiesFor(db, ctx.business.id);
  if (entities.length >= 20) return { ok: false, error: "That's the most business entities one group can hold." };
  const { data, error } = await db.from("legal_entities")
    .insert({ ...c.value, group_id: groupId, business_id: groupId ? null : ctx.business.id, created_by: ctx.user.id })
    .select("id").single();
  if (error) return { ok: false, error: error.message };
  revalidatePath("/app/locations");
  return { ok: true, id: data.id as string, message: `${c.value.name} added.` };
}

/** Rename an entity or change its type or state. */
export async function updateEntity(id: string, input: { name: string; type: string; state: string }): Promise<Result> {
  const ctx = await owner();
  if (!ctx) return { ok: false, error: "Only the salon's owner manages business entities." };
  const c = cleanEntity(input);
  if (!c.ok) return c;
  const db = createAdminClient();
  const { entities } = await entitiesFor(db, ctx.business.id);
  if (!entities.some((e) => e.id === id)) return { ok: false, error: "Business entity not found." };
  const { error } = await db.from("legal_entities").update(c.value).eq("id", id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/app/locations");
  return { ok: true };
}

/** Which legal entity owns a location's sales, payouts and exports. */
export async function assignEntity(businessId: string, entityId: string | null): Promise<Result> {
  const ctx = await owner();
  if (!ctx) return { ok: false, error: "Only the salon's owner manages business entities." };
  const db = createAdminClient();
  const { entities, assigned } = await entitiesFor(db, ctx.business.id);
  if (!(businessId in assigned)) return { ok: false, error: "That location isn't in this group." };
  const mine = await ownedSalons(db, ctx.user.id);
  if (businessId !== ctx.business.id && !mine.some((s) => s.id === businessId)) return { ok: false, error: "You can only change locations you own." };
  if (entityId && !entities.some((e) => e.id === entityId)) return { ok: false, error: "Business entity not found." };
  const { error } = await db.from("businesses").update({ legal_entity_id: entityId }).eq("id", businessId);
  if (error) return { ok: false, error: error.message };
  await recordAudit(db, {
    businessId, actorStaffId: businessId === ctx.business.id ? ctx.staff.id : null, actorUserId: ctx.user.id,
    action: "legal.entity_assigned", subjectType: "business", subjectId: businessId,
    before: { legal_entity: entities.find((e) => e.id === assigned[businessId])?.name ?? null },
    after: { legal_entity: entities.find((e) => e.id === entityId)?.name ?? null },
  });
  revalidatePath("/app/locations");
  return { ok: true };
}
