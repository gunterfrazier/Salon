/**
 * The approvals queue: things one person asks for and a manager or owner
 * decides. The rules here are pure so they can be tested without a database.
 */

export const APPROVAL_KINDS = {
  discount: "Discount over the allowed limit",
  void: "Void a sale",
  refund: "Refund",
  punch_correction: "Time clock correction",
  shift_override: "Shift over a staffing limit",
  price_change: "Catalog price change",
  time_off: "Time off",
} as const;

export type ApprovalKind = keyof typeof APPROVAL_KINDS;
export type ApprovalStatus = "pending" | "approved" | "denied" | "cancelled";
export type Decision = "approve" | "deny" | "cancel";

export const isApprovalKind = (k: string): k is ApprovalKind => k in APPROVAL_KINDS;

export interface DecideInput {
  status: ApprovalStatus;
  requestedBy: string | null;
  actorStaffId: string;
  actorRole: string;
  /** The actor has approvals.decide. */
  actorCanDecide: boolean;
  decision: Decision;
}

/**
 * Who may do what with a request:
 *  - only pending requests change;
 *  - the person who asked may cancel their own request;
 *  - approving or denying needs approvals.decide, and nobody but an owner
 *    approves their own request.
 */
export function checkDecision(i: DecideInput): { ok: true; status: ApprovalStatus } | { ok: false; error: string } {
  if (i.status !== "pending") return { ok: false, error: "This request was already decided." };
  if (i.decision === "cancel") {
    if (i.requestedBy && i.requestedBy === i.actorStaffId) return { ok: true, status: "cancelled" };
    if (i.actorCanDecide) return { ok: true, status: "cancelled" };
    return { ok: false, error: "Only the person who asked, or a manager, can cancel this." };
  }
  if (!i.actorCanDecide) return { ok: false, error: "Your role can't approve requests. Ask a manager or the owner." };
  if (i.decision === "approve" && i.requestedBy === i.actorStaffId && i.actorRole !== "owner") {
    return { ok: false, error: "Someone else has to approve your own request." };
  }
  return { ok: true, status: i.decision === "approve" ? "approved" : "denied" };
}

/** Cleans a free-text note or reason. */
export const cleanNote = (v: unknown, max = 500): string | null => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max) || null;
