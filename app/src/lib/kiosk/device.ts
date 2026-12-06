/**
 * Locked kiosk tablets: pure rules. A tablet is locked to one job, keeps a
 * device key in a cookie, and has no staff session. Wrong PINs lock it for a
 * while so nobody can guess a coworker's clock PIN.
 */

export const KIOSK_COOKIE = "cv_kiosk";
/** A locked tablet stays locked for 400 days (the longest a browser keeps a cookie). */
export const KIOSK_COOKIE_MAX_AGE = 400 * 24 * 60 * 60;

export const KIOSK_MODES = {
  check_in: { label: "Client check-in", hint: "Clients check in for appointments, fill in forms and join the walk-in line." },
  staff_clock: { label: "Staff time clock", hint: "Team members clock in and out and take breaks with their own PIN." },
  shop: { label: "Product display", hint: "Clients browse your retail products and Hairvana products, and scan to buy on their own phone." },
} as const;
export type KioskMode = keyof typeof KIOSK_MODES;
export const isKioskMode = (m: string): m is KioskMode => m in KIOSK_MODES;

/** 4 to 6 digits. */
export const cleanKioskPin = (raw: unknown): string | null => (typeof raw === "string" && /^\d{4,6}$/.test(raw.trim()) ? raw.trim() : null);

/** PINs too easy to guess. */
export function weakPin(pin: string): boolean {
  if (/^(\d)\1+$/.test(pin)) return true;
  const up = "0123456789", down = "9876543210";
  return up.includes(pin) || down.includes(pin);
}

export const FREE_TRIES = 5;

/**
 * After a wrong PIN: the new count, and when the tablet can be tried again.
 * Five free tries, then 5 minutes; every further five wrong doubles it, up to an hour.
 */
export function afterWrongPin(failed: number, now: Date): { failed: number; lockedUntil: string | null } {
  const n = failed + 1;
  if (n < FREE_TRIES || n % FREE_TRIES !== 0) return { failed: n, lockedUntil: null };
  const minutes = Math.min(60, 5 * 2 ** (n / FREE_TRIES - 1));
  return { failed: n, lockedUntil: new Date(now.getTime() + minutes * 60_000).toISOString() };
}

export function lockedFor(lockedUntil: string | null, now: Date): number {
  if (!lockedUntil) return 0;
  return Math.max(0, Math.ceil((Date.parse(lockedUntil) - now.getTime()) / 60_000));
}

/** What the PIN is stored as: tied to one location so the same digits elsewhere don't collide. */
export const pinInput = (businessId: string, pin: string) => `${businessId}:${pin}`;
