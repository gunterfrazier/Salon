import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { changedFields, unchanged } from "./diff";

export interface AuditEvent {
  businessId: string;
  actorStaffId?: string | null;
  actorUserId?: string | null;
  /** "area.verb", e.g. "team.role_changed", "catalog.prices_published". */
  action: string;
  subjectType: string;
  subjectId: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  reason?: string | null;
}

/**
 * Append one row to the salon's audit trail. Only changed fields are kept when
 * both versions are given; a change that changes nothing isn't recorded.
 * Never throws: a failed audit write is logged, not shown to the person.
 */
export async function recordAudit(db: SupabaseClient, ev: AuditEvent): Promise<void> {
  let before = ev.before ?? null;
  let after = ev.after ?? null;
  if (before && after) {
    const d = changedFields(before, after);
    if (unchanged(d)) return;
    before = d.before;
    after = d.after;
  }
  const { error } = await db.from("audit_events").insert({
    business_id: ev.businessId,
    actor_staff_id: ev.actorStaffId ?? null,
    actor_user_id: ev.actorUserId ?? null,
    action: ev.action,
    subject_type: ev.subjectType,
    subject_id: ev.subjectId,
    before,
    after,
    reason: ev.reason?.slice(0, 500) ?? null,
  });
  if (error) console.error(`[audit] ${ev.action} not recorded: ${error.message}`);
}
