import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { endBreak, startBreak, cleanBreaks, onBreak } from "../clock/breaks";
import { newKey, sha256 } from "../screens/pairing";
import { afterWrongPin, cleanKioskPin, lockedFor, pinInput, type KioskMode } from "./device";

export interface KioskDevice {
  id: string;
  businessId: string;
  name: string;
  mode: KioskMode;
}

/** The locked tablet behind a device key, or null when unknown or revoked. Notes that it was seen. */
export async function deviceFromKey(db: SupabaseClient, key: string | undefined): Promise<KioskDevice | null> {
  if (!key || !/^[0-9a-f]{64}$/.test(key)) return null;
  const { data } = await db.from("kiosk_devices").select("id,business_id,name,mode,revoked_at,last_seen_at").eq("key_hash", await sha256(key)).maybeSingle();
  if (!data || data.revoked_at) return null;
  // Don't write on every tap: once a minute is plenty for "last seen".
  if (!data.last_seen_at || Date.now() - Date.parse(data.last_seen_at as string) > 60_000) {
    await db.from("kiosk_devices").update({ last_seen_at: new Date().toISOString() }).eq("id", data.id);
  }
  return { id: data.id as string, businessId: data.business_id as string, name: data.name as string, mode: data.mode as KioskMode };
}

/** Lock a tablet to one job. Returns the device key to keep in its cookie (only its hash is stored). */
export async function pairDevice(db: SupabaseClient, d: { businessId: string; name: string; mode: KioskMode; exitPin: string; pairedBy: string }): Promise<string> {
  const key = newKey();
  const { error } = await db.from("kiosk_devices").insert({
    business_id: d.businessId, name: d.name, mode: d.mode, key_hash: await sha256(key),
    exit_pin_hash: await sha256(pinInput(d.businessId, d.exitPin)), paired_by: d.pairedBy,
  });
  if (error) throw new Error(error.message);
  return key;
}

type PinCheck<T> = { ok: true; value: T } | { ok: false; error: string };

/** Counts wrong PINs on this tablet and locks it for a while after too many. */
async function guarded<T>(db: SupabaseClient, device: KioskDevice, attempt: () => Promise<T | null>): Promise<PinCheck<T>> {
  const now = new Date();
  const { data: d } = await db.from("kiosk_devices").select("failed_pins,locked_until").eq("id", device.id).single();
  const wait = lockedFor((d?.locked_until as string | null) ?? null, now);
  if (wait > 0) return { ok: false, error: `Too many wrong PINs. Try again in ${wait} minute${wait === 1 ? "" : "s"}.` };
  const value = await attempt();
  if (value === null) {
    const next = afterWrongPin((d?.failed_pins as number) ?? 0, now);
    await db.from("kiosk_devices").update({ failed_pins: next.failed, locked_until: next.lockedUntil }).eq("id", device.id);
    return { ok: false, error: next.lockedUntil ? "Too many wrong PINs. This tablet is paused for a few minutes." : "That PIN didn't match." };
  }
  if ((d?.failed_pins as number) > 0) await db.from("kiosk_devices").update({ failed_pins: 0, locked_until: null }).eq("id", device.id);
  return { ok: true, value };
}

/** The exit PIN set when the tablet was locked. */
export async function checkExitPin(db: SupabaseClient, device: KioskDevice, raw: string): Promise<PinCheck<true>> {
  const pin = cleanKioskPin(raw);
  return guarded(db, device, async () => {
    if (!pin) return null;
    const { data } = await db.from("kiosk_devices").select("exit_pin_hash").eq("id", device.id).single();
    return data?.exit_pin_hash === (await sha256(pinInput(device.businessId, pin))) ? true : null;
  });
}

export type ClockAction = "in" | "out" | "break_start" | "break_end";

export interface ClockStatus {
  name: string;
  clockedIn: boolean;
  onBreak: boolean;
}

/** Who a staff clock PIN belongs to at this location (active, not suspended). */
async function staffByPin(db: SupabaseClient, businessId: string, pin: string): Promise<{ id: string; name: string } | null> {
  const { data } = await db.from("staff").select("id,display_name,active,suspended_at").eq("business_id", businessId)
    .eq("clock_pin_hash", await sha256(pinInput(businessId, pin))).maybeSingle();
  if (!data || !data.active || data.suspended_at) return null;
  return { id: data.id as string, name: data.display_name as string };
}

/** Where someone stands on the clock, after their PIN. */
export async function statusByPin(db: SupabaseClient, device: KioskDevice, raw: string): Promise<PinCheck<ClockStatus>> {
  const pin = cleanKioskPin(raw);
  return guarded(db, device, async () => {
    const who = pin ? await staffByPin(db, device.businessId, pin) : null;
    if (!who) return null;
    const { data: open } = await db.from("time_entries").select("breaks").eq("staff_id", who.id).is("clock_out", null).maybeSingle();
    return { name: who.name, clockedIn: !!open, onBreak: open ? onBreak(cleanBreaks(open.breaks)) : false };
  });
}

/**
 * Clock in, out, or take a break at a locked tablet. Times are the server's.
 * A punch is always recorded, even past a staffing limit: limits are reviewed
 * on the timesheet, never by refusing a record of work done.
 */
export async function punchByPin(db: SupabaseClient, device: KioskDevice, raw: string, action: ClockAction): Promise<PinCheck<{ name: string; message: string }>> {
  const pin = cleanKioskPin(raw);
  let failure: string | null = null;
  const r = await guarded(db, device, async () => {
    const who = pin ? await staffByPin(db, device.businessId, pin) : null;
    if (!who) return null;
    const now = new Date();
    const first = who.name.split(" ")[0];
    const { data: open } = await db.from("time_entries").select("id,business_id,breaks").eq("staff_id", who.id).is("clock_out", null).maybeSingle();
    const where = { onSite: true, kiosk: device.name };
    if (action === "in") {
      if (open) { failure = open.business_id === device.businessId ? "You're already clocked in." : "You're clocked in at another location. Clock out there first."; return { name: who.name, message: "" }; }
      const { error } = await db.from("time_entries").insert({ business_id: device.businessId, staff_id: who.id, clock_in: now.toISOString(), in_where: where, source: "kiosk" });
      if (error) { failure = error.code === "23505" ? "You're already clocked in." : "Couldn't clock you in. Tell a manager."; return { name: who.name, message: "" }; }
      return { name: who.name, message: `Clocked in, ${first}. Have a good shift.` };
    }
    if (!open || open.business_id !== device.businessId) { failure = "You're not clocked in here."; return { name: who.name, message: "" }; }
    const breaks = cleanBreaks(open.breaks);
    if (action === "out") {
      const closed = onBreak(breaks) ? (endBreak(breaks, now) as { ok: true; breaks: typeof breaks }).breaks : breaks;
      const { error } = await db.from("time_entries").update({ clock_out: now.toISOString(), out_where: where, breaks: closed }).eq("id", open.id).is("clock_out", null);
      if (error) { failure = "Couldn't clock you out. Tell a manager."; return { name: who.name, message: "" }; }
      return { name: who.name, message: `Clocked out. Thanks, ${first}!` };
    }
    const next = action === "break_start" ? startBreak(breaks, now) : endBreak(breaks, now);
    if (!next.ok) { failure = next.error; return { name: who.name, message: "" }; }
    const { error } = await db.from("time_entries").update({ breaks: next.breaks }).eq("id", open.id).is("clock_out", null);
    if (error) { failure = "Couldn't save your break. Tell a manager."; return { name: who.name, message: "" }; }
    return { name: who.name, message: action === "break_start" ? `Enjoy your break, ${first}.` : `Welcome back, ${first}.` };
  });
  if (!r.ok) return r;
  if (failure) return { ok: false, error: failure };
  return r;
}

/** Set (or clear) a team member's clock PIN. PINs are unique within a location. */
export async function setClockPin(db: SupabaseClient, businessId: string, staffId: string, pin: string | null): Promise<{ ok: true } | { ok: false; error: string }> {
  const hash = pin ? await sha256(pinInput(businessId, pin)) : null;
  const { error } = await db.from("staff").update({ clock_pin_hash: hash }).eq("id", staffId).eq("business_id", businessId);
  if (error) return { ok: false, error: error.code === "23505" ? "Choose a different PIN." : error.message };
  return { ok: true };
}
