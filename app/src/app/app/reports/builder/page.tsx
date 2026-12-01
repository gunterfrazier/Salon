import { StaffShell } from "@/components/StaffShell";
import { requirePermission } from "@/lib/context";
import { completedVisits } from "@/lib/data/insights";
import { cleanConfig, runReport, type BuilderConfig } from "@/lib/reports/builder";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIn } from "@/lib/time/zone";
import { parseRange } from "../range";
import ReportsNav from "../ReportsNav";
import BuilderView from "./BuilderView";

export const metadata = { title: "Build a report" };
export const dynamic = "force-dynamic";

/** Pick a measure, a grouping and a period; save the view for yourself or the team. */
export default async function BuilderPage({ searchParams }: { searchParams: Promise<{ range?: string; from?: string; to?: string; measure?: string; group?: string }> }) {
  const ctx = await requirePermission("reports.view");
  const sp = await searchParams;
  const r = parseRange(sp, todayIn(ctx.business.timezone));
  const config: BuilderConfig = cleanConfig({ measure: sp.measure, group: sp.group }) ?? { measure: "sales", group: "week" };
  const db = createAdminClient();
  const [visits, { data: saved }] = await Promise.all([
    completedVisits(db, ctx.business, r.from, r.to),
    db.from("saved_reports").select("id,name,shared,config,owner_staff_id").eq("business_id", ctx.business.id).or(`shared.eq.true,owner_staff_id.eq.${ctx.staff.id}`).order("created_at", { ascending: false }).limit(50),
  ]);
  const rows = runReport(visits, config, ctx.business.timezone);
  return (
    <StaffShell current="/app/reports">
      <ReportsNav current="/app/reports/builder" />
      <BuilderView
        config={config} range={r.key} from={r.from} to={r.to} visits={visits.length} rows={rows.map(({ label, value }) => ({ label, value }))}
        saved={(saved ?? []).map((s) => ({ id: s.id as string, name: s.name as string, shared: !!s.shared, mine: s.owner_staff_id === ctx.staff.id, config: cleanConfig(s.config) ?? config, range: ((s.config as { range?: string } | null)?.range) ?? "month" }))}
      />
    </StaffShell>
  );
}
