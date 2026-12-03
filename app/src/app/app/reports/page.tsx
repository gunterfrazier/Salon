import { StaffShell } from "@/components/StaffShell";
import { requirePermission } from "@/lib/context";
import { loadReport } from "@/lib/data/reports";
import { previousRange } from "@/lib/reports/build";
import { todayIn, zoneLabel } from "@/lib/time/zone";
import ReportsNav from "./ReportsNav";
import ReportView from "./ReportView";
import AccountsForm from "./AccountsForm";
import { cleanAccounts } from "@/lib/reports/journal";
import { parseRange, reportStaff } from "./range";

export const metadata = { title: "Reports" };
export const dynamic = "force-dynamic";

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ range?: string; from?: string; to?: string; staff?: string }> }) {
  const ctx = await requirePermission("reports.view");
  const tz = ctx.business.timezone;
  const sp = await searchParams;
  const r = parseRange(sp, todayIn(tz));
  const team = await reportStaff(ctx.supabase, ctx.business.id);
  const staffId = team.find((member) => member.id === sp.staff)?.id;
  const before = previousRange(r);
  const [report, prev, { data: acct }] = await Promise.all([
    loadReport(ctx.supabase, ctx.business, r.from, r.to, staffId),
    loadReport(ctx.supabase, ctx.business, before.from, before.to, staffId),
    ctx.supabase.from("businesses").select("accounting").eq("id", ctx.business.id).single(),
  ]);
  return (
    <StaffShell current="/app/reports">
      <ReportsNav current="/app/reports" />
      <ReportView r={report} prev={prev} range={r.key} zone={zoneLabel(tz)} location={ctx.business.name} team={team} staffId={staffId} />
      {ctx.can("settings.payments") && <AccountsForm initial={cleanAccounts(acct?.accounting as Record<string, unknown> | null)} />}
    </StaffShell>
  );
}
