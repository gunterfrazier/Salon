import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { money } from "../format";
import { notifyStaff } from "../notify/events";
import { formatDay, todayIn, wallParts } from "../time/zone";
import { cleanRentSettings, reminderToday, rentStatus, type RentPlan, type RentStatus } from "./rent";

type Row = { id: string; display_name: string; booth_rent_cents: number; booth_rent_period: "week" | "month"; booth_rent_due_day: number | null; booth_rent_since: string | null };

export const planOf = (r: Row): RentPlan | null =>
  r.booth_rent_since && r.booth_rent_cents > 0 ? { cents: r.booth_rent_cents, period: r.booth_rent_period, dueDay: r.booth_rent_due_day, since: r.booth_rent_since } : null;

/** Each booth renter's standing today (only those with rent and a start date). */
export async function rentStatuses(db: SupabaseClient, businessId: string, tz: string, onlyStaff?: string): Promise<Record<string, RentStatus & { plan: RentPlan }>> {
  let q = db.from("staff").select("id,display_name,booth_rent_cents,booth_rent_period,booth_rent_due_day,booth_rent_since").eq("business_id", businessId).eq("pay_type", "booth_rent").eq("active", true);
  if (onlyStaff) q = q.eq("id", onlyStaff);
  const { data: rows } = await q;
  const today = todayIn(tz);
  const out: Record<string, RentStatus & { plan: RentPlan }> = {};
  for (const r of (rows ?? []) as Row[]) {
    const plan = planOf(r);
    if (!plan) continue;
    const { data: pays } = await db.from("booth_rent_payments").select("amount_cents").eq("staff_id", r.id).gte("paid_on", plan.since);
    const paid = (pays ?? []).reduce((n, p) => n + (p.amount_cents as number), 0);
    out[r.id] = { ...rentStatus(plan, paid, today), plan };
  }
  return out;
}

/** Daily: rent coming due and past-due reminders, for salons that turned them on. Each goes out once a day at most. */
export async function runRentReminders(db: SupabaseClient, now: Date): Promise<{ sent: number }> {
  const { data: salons } = await db.from("businesses").select("id,timezone,rent_settings").eq("rent_settings->>on", "true");
  let sent = 0;
  for (const b of salons ?? []) {
    const settings = cleanRentSettings(b.rent_settings);
    const tz = b.timezone as string;
    const today = todayIn(tz, now);
    // Daytime only (the first run after 9 AM salon time); the dedupe key keeps it to once a day.
    if (wallParts(now, tz).hour < 9) continue;
    const statuses = await rentStatuses(db, b.id as string, tz);
    const { data: names } = await db.from("staff").select("id,display_name").in("id", Object.keys(statuses).length ? Object.keys(statuses) : ["00000000-0000-0000-0000-000000000000"]);
    for (const [staffId, st] of Object.entries(statuses)) {
      const r = reminderToday(st.plan, settings, st, today);
      if (!r) continue;
      const key = `rent:${staffId}:${today}`;
      const name = (names ?? []).find((n) => n.id === staffId)?.display_name ?? "A booth renter";
      if (r.kind === "upcoming") {
        await notifyStaff(b.id as string, staffId, "rentReminder", `Booth rent of ${money(r.cents)} is due ${formatDay(r.due, { weekday: "long", month: "short", day: "numeric" })}. Pay the salon or record it in Chairvana.`, key, () => true);
        sent++;
      } else {
        await notifyStaff(b.id as string, staffId, "rentPastDue", `Booth rent is past due: ${money(r.cents)} owed (${r.daysLate} day${r.daysLate === 1 ? "" : "s"} late). Please pay the salon.`, key, () => true);
        sent++;
        if (settings.tellOwner) {
          await notifyStaff(b.id as string, null, "rentPastDueOwner", `${name}'s booth rent is past due: ${money(r.cents)} owed (${r.daysLate} day${r.daysLate === 1 ? "" : "s"} late). See Pay in Chairvana.`, `${key}:owner`, () => true);
          sent++;
        }
      }
    }
  }
  return { sent };
}
