"use server";

import { revalidatePath } from "next/cache";
import { denied, getContext } from "@/lib/context";
import { isDateStr, todayIn } from "@/lib/time/zone";
import { money } from "@/lib/format";
import { notifyStaff } from "@/lib/notify/events";
import { cleanRentSettings, type RentSettings } from "@/lib/pay/rent";
import { rentStatuses } from "@/lib/pay/rent-server";

type Result = { ok: true } | { ok: false; error: string };
const METHODS = new Set(["cash", "venmo_direct", "cash_app_direct", "zelle", "paypal_me", "apple_cash", "other"]);

export interface PlanSave {
  payType: "none" | "commission" | "booth_rent" | "hourly" | "hourly_commission";
  servicePct: number;
  retailPct: number;
  rentCents: number;
  rentPeriod: "week" | "month";
  collectsOwn: boolean;
  hourlyCents?: number;
  rentDueDay?: number | null;
  rentSince?: string | null;
}

export async function savePayPlan(staffId: string, p: PlanSave): Promise<Result> {
  const ctx = await getContext();
  const no = denied(ctx, "team.manage");
  if (no) return no;
  if (!["none", "commission", "booth_rent", "hourly", "hourly_commission"].includes(p.payType)) return { ok: false, error: "Pick how they're paid." };
  const hourly = p.hourlyCents ?? 0;
  if (!Number.isInteger(hourly) || hourly < 0 || hourly > 100_000) return { ok: false, error: "Check the hourly rate." };
  if ((p.payType === "hourly" || p.payType === "hourly_commission") && hourly === 0) return { ok: false, error: "Enter their hourly rate." };
  const pct = (n: number) => Number.isFinite(n) && n >= 0 && n <= 100;
  if (!pct(p.servicePct) || !pct(p.retailPct)) return { ok: false, error: "Commission is a percent from 0 to 100." };
  if (!Number.isInteger(p.rentCents) || p.rentCents < 0 || p.rentCents > 10_000_000) return { ok: false, error: "Check the rent amount." };
  if (!["week", "month"].includes(p.rentPeriod)) return { ok: false, error: "Rent is per week or per month." };
  const dueDay = p.rentDueDay ?? null;
  if (dueDay !== null && (!Number.isInteger(dueDay) || dueDay < 0 || dueDay > (p.rentPeriod === "week" ? 6 : 28) || (p.rentPeriod === "month" && dueDay < 1))) return { ok: false, error: "Pick the day rent is due." };
  const since = p.rentSince ? (isDateStr(p.rentSince) ? p.rentSince : null) : null;
  if (p.rentSince && !since) return { ok: false, error: "Check the date they started renting." };
  const { error } = await ctx.supabase
    .from("staff")
    .update({ pay_type: p.payType, service_commission_pct: Math.round(p.servicePct * 100) / 100, retail_commission_pct: Math.round(p.retailPct * 100) / 100, booth_rent_cents: p.rentCents, booth_rent_period: p.rentPeriod, booth_collects_own: !!p.collectsOwn, hourly_rate_cents: hourly, booth_rent_due_day: dueDay,
      // The running balance counts from here; a new renter starts today.
      booth_rent_since: p.payType === "booth_rent" ? (since ?? todayIn(ctx.business.timezone)) : since })
    .eq("id", staffId)
    .eq("business_id", ctx.business.id);
  if (error) return { ok: false, error: "Couldn't save." };
  revalidatePath("/app/pay");
  return { ok: true };
}

export async function recordRent(staffId: string, cents: number, method: string, paidOn: string, note: string): Promise<Result> {
  const ctx = await getContext();
  const no = denied(ctx, "team.manage");
  if (no) return no;
  if (!Number.isInteger(cents) || cents <= 0 || cents > 10_000_000) return { ok: false, error: "Enter the amount." };
  if (!METHODS.has(method)) return { ok: false, error: "Pick how they paid." };
  if (!isDateStr(paidOn)) return { ok: false, error: "Pick the date." };
  const { data: st } = await ctx.supabase.from("staff").select("id").eq("id", staffId).eq("business_id", ctx.business.id).maybeSingle();
  if (!st) return { ok: false, error: "Pick the person." };
  const { error } = await ctx.supabase.from("booth_rent_payments").insert({ business_id: ctx.business.id, staff_id: staffId, amount_cents: cents, method, paid_on: paidOn, note: note.trim().slice(0, 200) || null });
  if (error) return { ok: false, error: "Couldn't save." };
  revalidatePath("/app/pay");
  return { ok: true };
}

export async function deleteRent(id: string): Promise<Result> {
  const ctx = await getContext();
  const no = denied(ctx, "team.manage");
  if (no) return no;
  const { error } = await ctx.supabase.from("booth_rent_payments").delete().eq("id", id).eq("business_id", ctx.business.id);
  if (error) return { ok: false, error: "Couldn't remove it." };
  revalidatePath("/app/pay");
  return { ok: true };
}

/** The salon's rent reminders: a heads-up before the due date, and while past due. */
export async function saveRentSettings(raw: RentSettings): Promise<Result> {
  const ctx = await getContext();
  const no = denied(ctx, "team.manage");
  if (no) return no;
  const { error } = await ctx.supabase.from("businesses").update({ rent_settings: cleanRentSettings(raw) }).eq("id", ctx.business.id);
  if (error) return { ok: false, error: "Couldn't save." };
  revalidatePath("/app/pay");
  return { ok: true };
}

/** Send a renter their balance now (text, email or push, as they get alerts). */
export async function remindRent(staffId: string): Promise<Result> {
  const ctx = await getContext();
  const no = denied(ctx, "team.manage");
  if (no) return no;
  const st = (await rentStatuses(ctx.supabase, ctx.business.id, ctx.business.timezone, staffId))[staffId];
  if (!st) return { ok: false, error: "Set their rent and the date they started renting first." };
  if (st.balance <= 0) return { ok: false, error: "They're paid up." };
  await notifyStaff(ctx.business.id, staffId, "rentReminder", `Booth rent reminder from ${ctx.business.name}: ${money(st.balance)} owed${st.daysLate ? ` (${st.daysLate} day${st.daysLate === 1 ? "" : "s"} late)` : ""}.`, `rent:${staffId}:manual:${Date.now()}`, () => true);
  return { ok: true };
}
