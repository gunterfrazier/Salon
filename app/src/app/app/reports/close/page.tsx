import { StaffShell } from "@/components/StaffShell";
import { requirePermission } from "@/lib/context";
import { closeSummary } from "@/lib/reports/close";
import { createAdminClient } from "@/lib/supabase/admin";
import { addDays, isDateStr, todayIn, zonedToUtc } from "@/lib/time/zone";
import ReportsNav from "../ReportsNav";
import CloseView from "./CloseView";

export const metadata = { title: "Daily close" };
export const dynamic = "force-dynamic";

/** One salon day: money taken by payment method, and the cash drawer counted against it. */
export default async function ClosePage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const ctx = await requirePermission("reports.view");
  const tz = ctx.business.timezone;
  const today = todayIn(tz);
  const sp = await searchParams;
  const day = isDateStr(sp.day) && sp.day <= today ? sp.day : today;
  const db = createAdminClient();
  const [{ data: pays }, { data: closed }, { data: recent }, { data: team }] = await Promise.all([
    db.from("payments").select("method,amount_cents").eq("business_id", ctx.business.id).eq("status", "succeeded")
      .gte("created_at", zonedToUtc(day, 0, tz).toISOString()).lt("created_at", zonedToUtc(addDays(day, 1), 0, tz).toISOString()).limit(5000),
    db.from("drawer_closes").select("opening_cents,cash_net_cents,counted_cents,variance_cents,tenders,note,closed_by,closed_at").eq("business_id", ctx.business.id).eq("day", day).maybeSingle(),
    db.from("drawer_closes").select("day,variance_cents").eq("business_id", ctx.business.id).order("day", { ascending: false }).limit(14),
    db.from("staff").select("id,display_name").eq("business_id", ctx.business.id),
  ]);
  const summary = closeSummary((pays ?? []).filter((p) => p.method !== "gift_card").map((p) => ({ method: p.method as string, cents: p.amount_cents as number })));
  const names = new Map((team ?? []).map((t) => [t.id as string, t.display_name as string]));
  return (
    <StaffShell current="/app/reports">
      <ReportsNav current="/app/reports/close" />
      <CloseView
        day={day} today={today} prev={addDays(day, -1)} next={day < today ? addDays(day, 1) : null}
        summary={summary}
        closed={closed ? {
          opening: closed.opening_cents as number, cashNet: closed.cash_net_cents as number, counted: closed.counted_cents as number,
          variance: closed.variance_cents as number, note: closed.note as string | null,
          by: closed.closed_by ? names.get(closed.closed_by as string) ?? "Former team member" : "Someone",
          at: new Intl.DateTimeFormat("en-US", { timeZone: tz, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(closed.closed_at as string)),
        } : null}
        recent={(recent ?? []).map((r) => ({ day: r.day as string, variance: r.variance_cents as number }))}
      />
    </StaffShell>
  );
}
