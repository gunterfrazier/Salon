"use server";

import { revalidatePath } from "next/cache";
import { denied, featureOff, getContext } from "@/lib/context";
import { checkInToday, joinAtKiosk, lookupToday, type KioskMatch } from "@/lib/kiosk/checkin";
import { createAdminClient } from "@/lib/supabase/admin";
import { lineBusiness } from "../walkins/business";

export type { KioskMatch };

/** Today's appointments for the phone number typed at the kiosk. */
export async function kioskLookup(phone: string): Promise<{ ok: true; matches: KioskMatch[] } | { ok: false; error: string }> {
  const ctx = await getContext();
  const featureBlock = featureOff(ctx, "kiosk");
  if (featureBlock) return featureBlock;
  const no = denied(ctx, "booking.manage");
  if (no) return no;
  return lookupToday(ctx.supabase, ctx.business, phone);
}

/** "I'm here": marks today's appointment checked in and alerts the stylist. The phone must match again. */
export async function kioskCheckIn(appointmentId: string, phone: string): Promise<{ ok: true; forms: { token: string; title: string }[] } | { ok: false; error: string }> {
  const ctx = await getContext();
  const featureBlock = featureOff(ctx, "kiosk");
  if (featureBlock) return featureBlock;
  const no = denied(ctx, "booking.manage");
  if (no) return no;
  const r = await checkInToday(ctx.supabase, ctx.business, appointmentId, phone);
  if (r.ok) {
    revalidatePath("/app/calendar");
    revalidatePath("/app/today");
  }
  return r;
}

/** A walk-in at the tablet: join the line, then their place and wait. */
export async function kioskJoin(name: string, phone: string): Promise<{ ok: true; place: number; wait: string } | { ok: false; error: string }> {
  const ctx = await getContext();
  const featureBlock = featureOff(ctx, "kiosk");
  if (featureBlock) return featureBlock;
  const no = denied(ctx, "booking.manage");
  if (no) return no;
  const r = await joinAtKiosk(createAdminClient(), await lineBusiness(ctx), name, phone);
  if (r.ok) revalidatePath("/app/walkins");
  return r;
}
