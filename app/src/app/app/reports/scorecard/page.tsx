import { StaffShell } from "@/components/StaffShell";
import { requirePermission } from "@/lib/context";
import { loadReport } from "@/lib/data/reports";
import { scorecard } from "@/lib/reports/scorecard";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIn } from "@/lib/time/zone";
import { parseRange } from "../range";
import ReportsNav from "../ReportsNav";
import ScorecardView from "./ScorecardView";

export const metadata = { title: "Scorecard" };
export const dynamic = "force-dynamic";

/** Each metric with its target, its counts, and whether it's on goal. */
export default async function ScorecardPage({ searchParams }: { searchParams: Promise<{ range?: string; from?: string; to?: string }> }) {
  const ctx = await requirePermission("reports.view");
  const r = parseRange(await searchParams, todayIn(ctx.business.timezone));
  const [report, { data: targets }] = await Promise.all([
    loadReport(ctx.supabase, ctx.business, r.from, r.to),
    createAdminClient().from("kpi_targets").select("kpi_key,target").eq("business_id", ctx.business.id),
  ]);
  const rows = scorecard(report, Object.fromEntries((targets ?? []).map((t) => [t.kpi_key as string, Number(t.target)])));
  return (
    <StaffShell current="/app/reports">
      <ReportsNav current="/app/reports/scorecard" />
      <ScorecardView range={r.key} from={r.from} to={r.to} canEdit={ctx.staff.role === "owner" || ctx.staff.role === "manager"}
        rows={rows.map((x) => ({ key: x.def.key, label: x.def.label, unit: x.def.unit, numerator: x.def.numerator, denominator: x.def.denominator ?? null, better: x.def.better, value: x.value, target: x.target, status: x.status }))} />
    </StaffShell>
  );
}
