"use server";

import { revalidatePath } from "next/cache";
import { recordAudit } from "@/lib/audit/audit";
import { denied, getContext } from "@/lib/context";
import { closeSummary, needsNote, parseCents, variance } from "@/lib/reports/close";
import { createAdminClient } from "@/lib/supabase/admin";
import { addDays, isDateStr, todayIn, zonedToUtc } from "@/lib/time/zone";

/**
 * Close a salon day: the server works out the day's cash from payments (never
 * from the form), records the count and the difference, and locks the day.
 */
export async function closeDay(input: { day: string; opening: string; counted: string; note: string }): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const ctx = await getContext();
  const no = denied(ctx, "reports.view");
  if (no) return no;
  const tz = ctx.business.timezone;
  if (!isDateStr(input.day) || input.day > todayIn(tz)) return { ok: false, error: "Pick a day up to today." };
  const opening = input.opening.trim() ? parseCents(input.opening) : 0;
  const counted = parseCents(input.counted);
  if (opening === null) return { ok: false, error: "Check the starting cash (the float)." };
  if (counted === null) return { ok: false, error: "Enter the cash you counted." };
  const db = createAdminClient();
  const { data: pays, error: pErr } = await db.from("payments").select("method,amount_cents").eq("business_id", ctx.business.id).eq("status", "succeeded")
    .gte("created_at", zonedToUtc(input.day, 0, tz).toISOString()).lt("created_at", zonedToUtc(addDays(input.day, 1), 0, tz).toISOString()).limit(5000);
  if (pErr) return { ok: false, error: pErr.message };
  const s = closeSummary((pays ?? []).filter((p) => p.method !== "gift_card").map((p) => ({ method: p.method as string, cents: p.amount_cents as number })));
  const v = variance(counted, opening, s.cashNet);
  const note = input.note.replace(/\s+/g, " ").trim().slice(0, 500) || null;
  if (needsNote(v) && !note) return { ok: false, error: `The drawer is ${v > 0 ? "over" : "short"} by $${(Math.abs(v) / 100).toFixed(2)}. Add a note saying why.` };
  const { data, error } = await db.from("drawer_closes").insert({
    business_id: ctx.business.id, day: input.day, opening_cents: opening, cash_net_cents: s.cashNet, counted_cents: counted, tenders: s.tenders, note, closed_by: ctx.staff.id,
  }).select("id,variance_cents").single();
  if (error) return { ok: false, error: error.code === "23505" ? "This day is already closed." : error.message };
  await recordAudit(db, { businessId: ctx.business.id, actorStaffId: ctx.staff.id, actorUserId: ctx.user.id, action: "finance.day_closed", subjectType: "drawer_close", subjectId: input.day, after: { counted, expected: opening + s.cashNet, variance: data.variance_cents }, reason: note });
  revalidatePath("/app/reports/close");
  return { ok: true, message: v === 0 ? "Closed. The drawer matches." : `Closed. The drawer is ${v > 0 ? "over" : "short"} by $${(Math.abs(v) / 100).toFixed(2)}.` };
}
