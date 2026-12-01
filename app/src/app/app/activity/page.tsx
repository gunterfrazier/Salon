import { StaffShell } from "@/components/StaffShell";
import { requirePermission } from "@/lib/context";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata = { title: "Activity log" };
export const dynamic = "force-dynamic";

const ACTIONS: Record<string, string> = {
  "team.role_changed": "Changed a role",
  "team.member_updated": "Updated a team member",
  "team.role_permissions_changed": "Changed what a role can do",
  "team.member_permissions_changed": "Changed one person's access",
  "catalog.prices_published": "Published catalog prices",
  "catalog.prices_undone": "Undid a catalog price change",
  "legal.entity_assigned": "Changed a location's business entity",
  "approval.approved": "Approved a request",
  "approval.denied": "Denied a request",
  "approval.cancelled": "Cancelled a request",
};

const show = (v: unknown) => (v === null || v === undefined ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v));

/** The salon's audit trail: who changed what, newest first. Read-only. */
export default async function ActivityPage() {
  const ctx = await requirePermission("team.manage");
  const db = createAdminClient();
  const [{ data: events }, { data: team }] = await Promise.all([
    db.from("audit_events").select("id,actor_staff_id,action,subject_type,before,after,reason,recorded_at").eq("business_id", ctx.business.id).order("recorded_at", { ascending: false }).limit(200),
    db.from("staff").select("id,display_name").eq("business_id", ctx.business.id),
  ]);
  const names = new Map((team ?? []).map((t) => [t.id as string, t.display_name as string]));
  const when = (iso: string) => new Intl.DateTimeFormat("en-US", { timeZone: ctx.business.timezone, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
  return (
    <StaffShell current="/app/activity">
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-4">
        <header>
          <h1 className="font-display text-3xl">Activity log</h1>
          <p className="text-sm text-muted">Changes to roles, access, prices and approvals. Entries can&apos;t be edited or deleted.</p>
        </header>
        {(events ?? []).length === 0 ? (
          <p className="rounded-xl border border-line bg-surface p-4 text-sm text-muted">Nothing recorded yet.</p>
        ) : (
          <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
            {(events ?? []).map((e) => {
              const after = (e.after ?? {}) as Record<string, unknown>;
              const before = (e.before ?? {}) as Record<string, unknown>;
              const fields = Object.keys(after).filter((k) => k !== "approval_id");
              return (
                <li key={e.id as number} className="space-y-1 px-4 py-3 text-sm">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-semibold">{ACTIONS[e.action as string] ?? (e.action as string)}</span>
                    <span className="text-muted">{e.actor_staff_id ? names.get(e.actor_staff_id as string) ?? "Former team member" : "System"} · {when(e.recorded_at as string)}</span>
                  </div>
                  {fields.length > 0 && (
                    <p className="text-muted">{fields.map((k) => `${k.replace(/_/g, " ")}: ${show(before[k])} → ${show(after[k])}`).join("; ")}</p>
                  )}
                  {e.reason && <p>“{e.reason as string}”</p>}
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </StaffShell>
  );
}
