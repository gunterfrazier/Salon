import { type NextRequest } from "next/server";
import { requirePermission } from "@/lib/context";
import { cleanClockSettings, hoursBy, weekOf } from "@/lib/clock/rules";
import { loadEntries } from "@/lib/clock/server";
import { toCsv } from "@/lib/reports/build";
import { addDays, isDateStr, toHHMM, todayIn, wallParts } from "@/lib/time/zone";

export const dynamic = "force-dynamic";

/** Timesheets for a week (Monday–Sunday) or a range, for payroll (Gusto, ADP, QuickBooks Payroll…). */
export async function GET(req: NextRequest) {
  const ctx = await requirePermission("time.manage");
  const tz = ctx.business.timezone;
  const sp = Object.fromEntries(req.nextUrl.searchParams);
  const from = isDateStr(sp.from) ? sp.from : weekOf(isDateStr(sp.week) ? sp.week : todayIn(tz));
  const to = isDateStr(sp.to) && sp.to >= from ? sp.to : addDays(from, 6);
  const [entries, { data: staff }, { data: b }] = await Promise.all([
    loadEntries(ctx.supabase, ctx.business.id, tz, from, to),
    ctx.supabase.from("staff").select("id,display_name,email,pay_type,hourly_rate_cents").eq("business_id", ctx.business.id),
    ctx.supabase.from("businesses").select("clock_settings").eq("id", ctx.business.id).single(),
  ]);
  const who = new Map((staff ?? []).map((s) => [s.id as string, s]));
  const closed = entries.filter((e) => e.clockOut);
  const totals = hoursBy(closed.map((e) => ({ staffId: e.staffId, date: wallParts(new Date(e.clockIn), tz).date, minutes: Math.round((Date.parse(e.clockOut!) - Date.parse(e.clockIn)) / 60000) })), cleanClockSettings(b?.clock_settings));
  const h = (m: number) => (m / 60).toFixed(2);
  const table: (string | number | null)[][] = [
    ["Employee", "Email", "Date", "Clock in", "Clock out", "Hours", "Note"],
    ...closed.map((e) => {
      const s = who.get(e.staffId);
      const a = wallParts(new Date(e.clockIn), tz);
      return [s?.display_name ?? "", s?.email ?? "", a.date, toHHMM(a.minutes), toHHMM(wallParts(new Date(e.clockOut!), tz).minutes), h(Math.round((Date.parse(e.clockOut!) - Date.parse(e.clockIn)) / 60000)), [e.note, e.edited ? "edited" : null].filter(Boolean).join(" · ")];
    }),
    [],
    ["Employee", "Email", "Regular hours", "Overtime hours", "Total hours", "Hourly rate"],
    ...totals.map((t) => {
      const s = who.get(t.staffId);
      const rate = (s?.hourly_rate_cents as number | undefined) ?? 0;
      return [s?.display_name ?? "", s?.email ?? "", h(t.minutes - t.overtimeMinutes), h(t.overtimeMinutes), h(t.minutes), rate ? (rate / 100).toFixed(2) : ""];
    }),
  ];
  const name = `${ctx.business.name.replace(/[^\w]+/g, "-")}-timesheets-${from}-to-${to}.csv`;
  return new Response("﻿" + toCsv(table) + "\r\n", { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" } });
}
