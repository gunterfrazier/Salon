"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getContext } from "@/lib/context";
import { cleanDisplayName } from "@/lib/staff/names";
import { cleanSharing, kindOf } from "@/lib/staff/sharing";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type PwState = { status: "idle" | "saved" | "error"; message?: string };

export async function setPassword(_: PwState, form: FormData): Promise<PwState> {
  const pw = String(form.get("password") ?? "");
  const again = String(form.get("confirm") ?? "");
  if (pw.length < 8) return { status: "error", message: "Use at least 8 characters." };
  if (pw !== again) return { status: "error", message: "The two passwords don't match." };
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/app/login");
  const { error } = await supabase.auth.updateUser({ password: pw, data: { has_password: true } });
  if (error) {
    if (/same|different/i.test(error.message)) return { status: "error", message: "That's your current password. Pick a new one." };
    if (/weak|pwned|leak/i.test(error.message)) return { status: "error", message: "That password is too common. Try a longer one." };
    return { status: "error", message: error.message };
  }
  return { status: "saved" };
}

export type NameState = { status: "idle" | "saved" | "error"; message?: string; name?: string };

/** The name you show as, on every salon you work at (calendars, booking page, messages to clients). */
export async function setMyName(_: NameState, form: FormData): Promise<NameState> {
  const name = cleanDisplayName(form.get("name"));
  if (!name) return { status: "error", message: "Type the name clients and coworkers know you by (not an email address)." };
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/app/login");
  // Remembered on the login too, so salons you join later start with it.
  await supabase.auth.updateUser({ data: { display_name: name } });
  const { error } = await createAdminClient().from("staff").update({ display_name: name }).eq("auth_user_id", data.user.id);
  if (error) return { status: "error", message: error.message };
  revalidatePath("/app", "layout");
  return { status: "saved", name };
}

/** Sign out of every device (e.g. a lost phone). */
export async function signOutEverywhere() {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "global" });
  redirect("/app/login");
}

export type SharingState = { status: "idle" | "saved" | "error"; message?: string };

/** A booth renter's own calendar: who at the salon sees it and books it, and online booking. */
export async function setMySharing(_: SharingState, form: FormData): Promise<SharingState> {
  const ctx = await getContext();
  const { data: me } = await ctx.supabase.from("staff").select("id,role,pay_type").eq("id", ctx.staff.id).single();
  if (!me || kindOf(me) !== "booth") return { status: "error", message: "Only booth renters set this. Your salon's owner decides who sees the calendar." };
  const sharing = cleanSharing({ see: form.get("see"), book: form.get("book"), online: form.get("online") === "on" });
  const { error } = await createAdminClient().from("staff").update({ calendar_sharing: sharing }).eq("id", me.id).eq("business_id", ctx.business.id);
  if (error) return { status: "error", message: error.message };
  revalidatePath("/app", "layout");
  return { status: "saved" };
}

export type PinState = { status: "idle" | "saved" | "cleared" | "error"; message?: string };

/** Your PIN for the staff time clock tablet at this salon. */
export async function setMyClockPin(_: PinState, form: FormData): Promise<PinState> {
  const { cleanKioskPin, weakPin } = await import("@/lib/kiosk/device");
  const { setClockPin } = await import("@/lib/kiosk/server");
  const ctx = await getContext();
  if (form.get("clear") === "1") {
    const r = await setClockPin(createAdminClient(), ctx.business.id, ctx.staff.id, null);
    return r.ok ? { status: "cleared" } : { status: "error", message: r.error };
  }
  const pin = cleanKioskPin(form.get("pin"));
  if (!pin) return { status: "error", message: "Use 4 to 6 digits." };
  if (weakPin(pin)) return { status: "error", message: "Pick something harder to guess than 1234 or 1111." };
  if (pin !== String(form.get("confirm") ?? "").trim()) return { status: "error", message: "The two PINs don't match." };
  const r = await setClockPin(createAdminClient(), ctx.business.id, ctx.staff.id, pin);
  return r.ok ? { status: "saved" } : { status: "error", message: r.error };
}
