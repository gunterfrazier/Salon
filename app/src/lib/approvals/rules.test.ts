import { describe, expect, it } from "vitest";
import { checkDecision, cleanNote, isApprovalKind } from "./rules";

const base = { status: "pending" as const, requestedBy: "desk", actorStaffId: "mgr", actorRole: "manager", actorCanDecide: true };

describe("approval decisions", () => {
  it("lets a manager approve or deny someone else's request", () => {
    expect(checkDecision({ ...base, decision: "approve" })).toEqual({ ok: true, status: "approved" });
    expect(checkDecision({ ...base, decision: "deny" })).toEqual({ ok: true, status: "denied" });
  });
  it("blocks people without the permission", () => {
    expect(checkDecision({ ...base, actorCanDecide: false, decision: "approve" }).ok).toBe(false);
  });
  it("never lets a non-owner approve their own request", () => {
    expect(checkDecision({ ...base, actorStaffId: "desk", decision: "approve" }).ok).toBe(false);
    expect(checkDecision({ ...base, actorStaffId: "desk", actorRole: "owner", decision: "approve" }).ok).toBe(true);
    // ...but they can deny or cancel it.
    expect(checkDecision({ ...base, actorStaffId: "desk", decision: "deny" }).ok).toBe(true);
  });
  it("lets the requester cancel without the permission", () => {
    expect(checkDecision({ ...base, actorStaffId: "desk", actorCanDecide: false, decision: "cancel" })).toEqual({ ok: true, status: "cancelled" });
    expect(checkDecision({ ...base, actorStaffId: "other", actorCanDecide: false, decision: "cancel" }).ok).toBe(false);
  });
  it("leaves decided requests alone", () => {
    expect(checkDecision({ ...base, status: "approved", decision: "deny" }).ok).toBe(false);
  });
  it("knows its kinds and cleans notes", () => {
    expect(isApprovalKind("refund")).toBe(true);
    expect(isApprovalKind("payroll")).toBe(false);
    expect(cleanNote("  too   many\nspaces ")).toBe("too many spaces");
    expect(cleanNote("   ")).toBeNull();
  });
});
