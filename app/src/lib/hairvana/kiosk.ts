import "server-only";
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterWrongPin, cleanKioskPin } from "../kiosk/device";

/** The Hairvana kiosk: a paired tablet, salon sign-in by phone + kiosk PIN, and pickup codes. */

export const HVK_DEVICE = "hv_kiosk";
export const HVK_SALON = "hv_kiosk_salon";
export const SALON_MINUTES = 15;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const secret = () => process.env.HV_KIOSK_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "dev-only-secret";

export async function kioskFromKey(db: SupabaseClient, key: string | undefined) {
  if (!key || !/^[0-9a-f]{64}$/.test(key)) return null;
  const { data } = await db.from("hv_kiosks").select("id,name,revoked_at,last_seen_at,failed_codes,locked_until").eq("key_hash", sha(key)).maybeSingle();
  if (!data || data.revoked_at) return null;
  if (!data.last_seen_at || Date.now() - Date.parse(data.last_seen_at) > 60_000) await db.from("hv_kiosks").update({ last_seen_at: new Date().toISOString() }).eq("id", data.id);
  return data as { id: string; name: string; failed_codes: number; locked_until: string | null };
}

/** HQ adds a kiosk: a 6-digit pairing code, good for 15 minutes. */
export async function newPairCode(db: SupabaseClient, name: string, by: string): Promise<string> {
  for (let i = 0; i < 5; i++) {
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    const { error } = await db.from("hv_kiosks").insert({ name, pair_code_hash: sha(`pair:${code}`), pair_expires_at: new Date(Date.now() + 15 * 60_000).toISOString(), created_by: by });
    if (!error) return code;
  }
  throw new Error("Couldn't make a pairing code. Try again.");
}

/** The tablet enters the pairing code and gets its device key (only the hash is kept). */
export async function pairWithCode(db: SupabaseClient, code: string): Promise<string | null> {
  if (!/^\d{6}$/.test(code)) return null;
  const key = randomBytes(32).toString("hex");
  const { data } = await db.from("hv_kiosks").update({ key_hash: sha(key), pair_code_hash: null, pair_expires_at: null, paired_at: new Date().toISOString() })
    .eq("pair_code_hash", sha(`pair:${code}`)).gt("pair_expires_at", new Date().toISOString()).is("revoked_at", null).select("id");
  return data?.length ? key : null;
}

/** A signed, short-lived salon session for the kiosk (no account login on a shared tablet). */
export function salonToken(businessId: string, kioskId: string, now = Date.now()): string {
  const exp = now + SALON_MINUTES * 60_000;
  const body = `${businessId}.${kioskId}.${exp}`;
  return `${body}.${createHmac("sha256", secret()).update(body).digest("hex")}`;
}
export function readSalonToken(token: string | undefined, kioskId: string, now = Date.now()): string | null {
  const parts = (token ?? "").split(".");
  if (parts.length !== 4) return null;
  const [biz, kiosk, exp, sig] = parts;
  const want = createHmac("sha256", secret()).update(`${biz}.${kiosk}.${exp}`).digest("hex");
  if (sig.length !== want.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  if (kiosk !== kioskId || Number(exp) < now || !/^[0-9a-f-]{36}$/i.test(biz)) return null;
  return biz;
}

export const pinHash = (businessId: string, pin: string) => sha(`hvk:${businessId}:${pin}`);
const digits = (p: string) => p.replace(/\D/g, "").slice(-10);

/** Salon sign-in: the salon's phone number and its kiosk PIN. Wrong PINs lock that salon's kiosk sign-in for a while. */
export async function salonSignIn(db: SupabaseClient, phone: string, rawPin: string): Promise<{ ok: true; businessId: string; name: string } | { ok: false; error: string }> {
  const pin = cleanKioskPin(rawPin);
  const p = digits(phone);
  if (p.length !== 10 || !pin) return { ok: false, error: "Enter your salon's phone number and kiosk PIN." };
  const { data: biz } = await db.from("businesses").select("id,name,phone,status").ilike("phone", `%${p.slice(-4)}%`).limit(50);
  const matches = (biz ?? []).filter((b) => digits(String(b.phone ?? "")) === p && b.status === "active");
  if (!matches.length) return { ok: false, error: "We couldn't find a salon with that phone number and PIN." };
  const { data: accts } = await db.from("hv_accounts").select("business_id,kiosk_pin_hash,kiosk_failed,kiosk_locked_until").in("business_id", matches.map((b) => b.id));
  const now = new Date();
  for (const a of accts ?? []) {
    if (!a.kiosk_pin_hash) continue;
    if (a.kiosk_locked_until && Date.parse(a.kiosk_locked_until) > now.getTime()) return { ok: false, error: "Too many wrong PINs. Try again in a few minutes, or ask the front desk." };
    if (a.kiosk_pin_hash === pinHash(a.business_id, pin)) {
      await db.from("hv_accounts").update({ kiosk_failed: 0, kiosk_locked_until: null }).eq("business_id", a.business_id);
      return { ok: true, businessId: a.business_id, name: matches.find((b) => b.id === a.business_id)!.name as string };
    }
  }
  for (const a of accts ?? []) {
    if (!a.kiosk_pin_hash) continue;
    const next = afterWrongPin(a.kiosk_failed ?? 0, now);
    await db.from("hv_accounts").update({ kiosk_failed: next.failed, kiosk_locked_until: next.lockedUntil }).eq("business_id", a.business_id);
  }
  return { ok: false, error: (accts ?? []).some((a) => a.kiosk_pin_hash) ? "We couldn't find a salon with that phone number and PIN." : "Your salon hasn't set a kiosk PIN yet. The owner can set one in Chairvana under Supplies → Account." };
}

/** A fresh 6-digit pickup code not used by another order waiting for pickup. */
export async function setPickupCode(db: SupabaseClient, orderId: string): Promise<string | null> {
  for (let i = 0; i < 8; i++) {
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    const { error } = await db.from("hv_orders").update({ pickup_code: code }).eq("id", orderId);
    if (!error) return code;
  }
  return null;
}

/** The kiosk looks up an order by pickup code; wrong codes lock the tablet for a while. */
export async function findPickup(db: SupabaseClient, kiosk: { id: string; failed_codes: number; locked_until: string | null }, code: string) {
  const now = new Date();
  if (kiosk.locked_until && Date.parse(kiosk.locked_until) > now.getTime()) return { ok: false as const, error: "Too many wrong codes. Ask the front desk for help." };
  const { data: o } = /^\d{6}$/.test(code) ? await db.from("hv_orders").select("id,number,business_id,businesses(name),hv_lockers(label),hv_order_lines(name,qty)").eq("pickup_code", code).eq("status", "ready_for_pickup").maybeSingle() : { data: null };
  if (!o) {
    const next = afterWrongPin(kiosk.failed_codes, now);
    await db.from("hv_kiosks").update({ failed_codes: next.failed, locked_until: next.lockedUntil }).eq("id", kiosk.id);
    return { ok: false as const, error: "That code doesn't match an order waiting for pickup. Check your email or text." };
  }
  await db.from("hv_kiosks").update({ failed_codes: 0, locked_until: null }).eq("id", kiosk.id);
  return {
    ok: true as const,
    order: { id: o.id as string, number: o.number as number, salon: (o.businesses as unknown as { name: string } | null)?.name ?? "", locker: (o.hv_lockers as unknown as { label: string } | null)?.label ?? null, lines: o.hv_order_lines as { name: string; qty: number }[] },
  };
}
