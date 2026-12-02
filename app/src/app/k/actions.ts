"use server";

import { featuresOf } from "@/lib/features/server";
import { cookies } from "next/headers";
import { checkInToday, joinAtKiosk, lineBusinessById, lookupToday, type KioskMatch } from "@/lib/kiosk/checkin";
import { KIOSK_COOKIE } from "@/lib/kiosk/device";
import { checkExitPin, deviceFromKey, punchByPin, statusByPin, type ClockAction, type ClockStatus, type KioskDevice } from "@/lib/kiosk/server";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Actions for a locked kiosk tablet. Each one checks the tablet's device key
 * and its job: a check-in tablet can't touch the clock, and the other way round.
 */

type Fail = { ok: false; error: string };
const GONE: Fail = { ok: false, error: "This tablet isn't set up as a kiosk any more. Ask a manager." };

async function device(mode: KioskDevice["mode"]): Promise<{ db: ReturnType<typeof createAdminClient>; d: KioskDevice } | null> {
  const db = createAdminClient();
  const d = await deviceFromKey(db, (await cookies()).get(KIOSK_COOKIE)?.value);
  if (!d || d.mode !== mode || !(await featuresOf(d.businessId, db)).has("kiosk")) return null;
  return { db, d };
}

async function salon(db: ReturnType<typeof createAdminClient>, id: string) {
  const { data } = await db.from("businesses").select("id,timezone").eq("id", id).single();
  return data as { id: string; timezone: string };
}

export async function deviceLookup(phone: string): Promise<{ ok: true; matches: KioskMatch[] } | Fail> {
  const k = await device("check_in");
  if (!k) return GONE;
  return lookupToday(k.db, await salon(k.db, k.d.businessId), phone);
}

export async function deviceCheckIn(appointmentId: string, phone: string): Promise<{ ok: true; forms: { token: string; title: string }[] } | Fail> {
  const k = await device("check_in");
  if (!k) return GONE;
  return checkInToday(k.db, await salon(k.db, k.d.businessId), appointmentId, phone);
}

export async function deviceJoin(name: string, phone: string): Promise<{ ok: true; place: number; wait: string } | Fail> {
  const k = await device("check_in");
  if (!k) return GONE;
  const b = await lineBusinessById(k.db, k.d.businessId);
  if (!b) return GONE;
  return joinAtKiosk(k.db, b, name, phone);
}

export async function clockStatus(pin: string): Promise<{ ok: true; value: ClockStatus } | Fail> {
  const k = await device("staff_clock");
  if (!k) return GONE;
  return statusByPin(k.db, k.d, pin);
}

export async function clockPunch(pin: string, action: ClockAction): Promise<{ ok: true; value: { name: string; message: string } } | Fail> {
  if (!["in", "out", "break_start", "break_end"].includes(action)) return { ok: false, error: "Pick clock in or out." };
  const k = await device("staff_clock");
  if (!k) return GONE;
  return punchByPin(k.db, k.d, pin, action);
}

/** Unlock with the exit PIN: the tablet forgets its key and goes to the sign-in page. */
export async function exitKiosk(pin: string): Promise<{ ok: true } | Fail> {
  const db = createAdminClient();
  const jar = await cookies();
  const d = await deviceFromKey(db, jar.get(KIOSK_COOKIE)?.value);
  if (!d) {
    jar.delete(KIOSK_COOKIE);
    return { ok: true };
  }
  const r = await checkExitPin(db, d, pin);
  if (!r.ok) return r;
  await db.from("kiosk_devices").update({ revoked_at: new Date().toISOString() }).eq("id", d.id);
  jar.delete(KIOSK_COOKIE);
  return { ok: true };
}
