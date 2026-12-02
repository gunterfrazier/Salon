"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { recordAudit } from "@/lib/audit/audit";
import { featureOff, getContext } from "@/lib/context";
import { cleanKioskPin, isKioskMode, KIOSK_COOKIE, KIOSK_COOKIE_MAX_AGE, weakPin } from "@/lib/kiosk/device";
import { pairDevice } from "@/lib/kiosk/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: true } | { ok: false; error: string };

async function manager() {
  const ctx = await getContext();
  if (featureOff(ctx, "kiosk")) return null;
  return ctx.can("settings.salon") || ctx.can("time.manage") ? ctx : null;
}

/**
 * Lock the tablet this is running on: it gets its own device key, the staff
 * sign-in on it ends, and it opens the kiosk. Only the exit PIN unlocks it.
 */
export async function lockThisTablet(input: { name: string; mode: string; exitPin: string }): Promise<Result> {
  const ctx = await manager();
  if (!ctx) return { ok: false, error: "Ask a manager to set up kiosk tablets." };
  const name = String(input.name ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
  if (!name) return { ok: false, error: "Name the tablet, e.g. “Front door” or “Back room clock”." };
  if (!isKioskMode(input.mode)) return { ok: false, error: "Pick what the tablet is for." };
  const pin = cleanKioskPin(input.exitPin);
  if (!pin) return { ok: false, error: "The exit PIN is 4 to 6 digits." };
  if (weakPin(pin)) return { ok: false, error: "Pick a PIN that's harder to guess than 1234 or 1111." };
  const db = createAdminClient();
  const key = await pairDevice(db, { businessId: ctx.business.id, name, mode: input.mode, exitPin: pin, pairedBy: ctx.staff.id });
  await recordAudit(db, { businessId: ctx.business.id, actorStaffId: ctx.staff.id, actorUserId: ctx.user.id, action: "kiosk.locked", subjectType: "kiosk_device", subjectId: name, after: { name, mode: input.mode } });
  (await cookies()).set(KIOSK_COOKIE, key, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: KIOSK_COOKIE_MAX_AGE });
  // No staff session stays on a shared tablet.
  await (await createClient()).auth.signOut({ scope: "local" });
  redirect("/k");
}

/** Turn a tablet off remotely (lost, stolen or replaced). It shows a "not set up" screen on its next tap. */
export async function revokeDevice(id: string): Promise<Result> {
  const ctx = await manager();
  if (!ctx) return { ok: false, error: "Ask a manager to manage kiosk tablets." };
  const db = createAdminClient();
  const { data, error } = await db.from("kiosk_devices").update({ revoked_at: new Date().toISOString() }).eq("business_id", ctx.business.id).eq("id", id).is("revoked_at", null).select("name");
  if (error) return { ok: false, error: error.message };
  if (data?.length) await recordAudit(db, { businessId: ctx.business.id, actorStaffId: ctx.staff.id, actorUserId: ctx.user.id, action: "kiosk.revoked", subjectType: "kiosk_device", subjectId: id, after: { name: data[0].name } });
  revalidatePath("/app/devices");
  return { ok: true };
}
