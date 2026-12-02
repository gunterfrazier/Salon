"use server";

import { revalidatePath } from "next/cache";
import { decideApproval } from "@/lib/approvals/server";
import { applyApproved } from "@/lib/approvals/apply";
import type { Decision } from "@/lib/approvals/rules";
import { getContext } from "@/lib/context";
import { createAdminClient } from "@/lib/supabase/admin";

type Result = { ok: true; message?: string } | { ok: false; error: string };

/** Approve, deny or cancel one request. */
export async function decide(id: string, decision: Decision, note: string): Promise<Result> {
  const ctx = await getContext();
  if (!["approve", "deny", "cancel"].includes(decision)) return { ok: false, error: "Pick approve or deny." };
  const r = await decideApproval(createAdminClient(), {
    businessId: ctx.business.id, id, decision, note,
    actor: { staffId: ctx.staff.id, role: ctx.staff.role, canDecide: ctx.can("approvals.decide") },
  });
  if (!r.ok) return r;
  if (r.row.status === "approved") {
    const applied = await applyApproved(createAdminClient(), { id: ctx.business.id, timezone: ctx.business.timezone }, r.row, ctx.staff.id);
    if (!applied.ok) return { ok: false, error: `Approved, but the change couldn't be made: ${applied.error} Make it by hand.` };
  }
  revalidatePath("/app/approvals");
  return { ok: true, message: r.row.status === "approved" ? "Approved." : r.row.status === "denied" ? "Denied." : "Cancelled." };
}
