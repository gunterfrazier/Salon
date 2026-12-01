import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { checkDecision, cleanNote, isApprovalKind, type ApprovalKind, type ApprovalStatus, type Decision } from "./rules";

export interface ApprovalRow {
  id: string;
  kind: ApprovalKind;
  status: ApprovalStatus;
  subject_type: string;
  subject_id: string;
  summary: string;
  payload: Record<string, unknown>;
  reason: string | null;
  requested_by: string | null;
  decided_by: string | null;
  decided_at: string | null;
  decision_note: string | null;
  created_at: string;
}

const COLS = "id,kind,status,subject_type,subject_id,summary,payload,reason,requested_by,decided_by,decided_at,decision_note,created_at";

/** Ask for an approval. One open request per thing: asking again returns the open one. */
export async function requestApproval(
  db: SupabaseClient,
  r: { businessId: string; kind: ApprovalKind; subjectType: string; subjectId: string; summary: string; payload?: Record<string, unknown>; reason?: string | null; requestedBy: string },
): Promise<{ ok: true; id: string; existing: boolean } | { ok: false; error: string }> {
  if (!isApprovalKind(r.kind)) return { ok: false, error: "Unknown request type." };
  const summary = cleanNote(r.summary, 200);
  if (!summary) return { ok: false, error: "Describe what needs approval." };
  const { data: open } = await db.from("approvals").select("id").eq("business_id", r.businessId).eq("kind", r.kind)
    .eq("subject_type", r.subjectType).eq("subject_id", r.subjectId).eq("status", "pending").maybeSingle();
  if (open) return { ok: true, id: open.id as string, existing: true };
  const { data, error } = await db.from("approvals").insert({
    business_id: r.businessId, kind: r.kind, subject_type: r.subjectType, subject_id: r.subjectId, summary,
    payload: r.payload ?? {}, reason: cleanNote(r.reason), requested_by: r.requestedBy,
  }).select("id").single();
  if (error) return { ok: false, error: error.message };
  return { ok: true, id: data.id as string, existing: false };
}

/** Approve, deny or cancel. The database records the decision in the audit trail. */
export async function decideApproval(
  db: SupabaseClient,
  d: { businessId: string; id: string; decision: Decision; note?: string | null; actor: { staffId: string; role: string; canDecide: boolean } },
): Promise<{ ok: true; row: ApprovalRow } | { ok: false; error: string }> {
  const { data: row } = await db.from("approvals").select(COLS).eq("business_id", d.businessId).eq("id", d.id).maybeSingle();
  if (!row) return { ok: false, error: "Request not found." };
  const check = checkDecision({
    status: row.status as ApprovalStatus, requestedBy: row.requested_by as string | null,
    actorStaffId: d.actor.staffId, actorRole: d.actor.role, actorCanDecide: d.actor.canDecide, decision: d.decision,
  });
  if (!check.ok) return check;
  const { data: updated, error } = await db.from("approvals")
    .update({ status: check.status, decided_by: d.actor.staffId, decided_at: new Date().toISOString(), decision_note: cleanNote(d.note) })
    .eq("id", d.id).eq("business_id", d.businessId).eq("status", "pending").select(COLS).maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!updated) return { ok: false, error: "Someone else decided this a moment ago." };
  return { ok: true, row: updated as unknown as ApprovalRow };
}

/** Open requests first, then the latest decisions. */
export async function listApprovals(db: SupabaseClient, businessId: string, opts: { status?: ApprovalStatus | "decided"; limit?: number } = {}): Promise<ApprovalRow[]> {
  let q = db.from("approvals").select(COLS).eq("business_id", businessId);
  if (opts.status === "decided") q = q.neq("status", "pending");
  else if (opts.status) q = q.eq("status", opts.status);
  const { data } = await q.order("created_at", { ascending: false }).limit(opts.limit ?? 100);
  return (data ?? []) as unknown as ApprovalRow[];
}
