import { StaffShell } from "@/components/StaffShell";
import { listApprovals } from "@/lib/approvals/server";
import { requirePermission } from "@/lib/context";
import { createAdminClient } from "@/lib/supabase/admin";
import ApprovalsView from "./ApprovalsView";

export const metadata = { title: "Approvals" };
export const dynamic = "force-dynamic";

/** One queue for things a manager or owner has to OK. */
export default async function ApprovalsPage() {
  const ctx = await requirePermission("approvals.decide");
  const db = createAdminClient();
  const [open, decided, { data: team }] = await Promise.all([
    listApprovals(db, ctx.business.id, { status: "pending" }),
    listApprovals(db, ctx.business.id, { status: "decided", limit: 30 }),
    db.from("staff").select("id,display_name").eq("business_id", ctx.business.id),
  ]);
  const names = Object.fromEntries((team ?? []).map((t) => [t.id as string, t.display_name as string]));
  return (
    <StaffShell current="/app/approvals">
      <ApprovalsView open={open} decided={decided} names={names} me={ctx.staff.id} isOwner={ctx.staff.role === "owner"} timezone={ctx.business.timezone} />
    </StaffShell>
  );
}
