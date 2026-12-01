import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { applyCorrection } from "../clock/correct";
import type { ApprovalRow } from "./server";

/**
 * Carry out an approved request. Kinds without an automatic change (a
 * discount or refund given at checkout) only record the decision.
 */
export async function applyApproved(db: SupabaseClient, salon: { id: string; timezone: string }, row: ApprovalRow, approver: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (row.kind === "punch_correction" && row.subject_type === "time_entry") {
    const p = row.payload as { date?: string; in?: string; out?: string | null };
    if (typeof p.date !== "string" || typeof p.in !== "string") return { ok: false, error: "The request is missing its times." };
    const why = `Approved request${row.reason ? `: ${row.reason}` : ""}`.slice(0, 300);
    const r = await applyCorrection(db, salon.id, salon.timezone, row.subject_id, { date: p.date, in: p.in, out: typeof p.out === "string" ? p.out : null }, approver, why);
    if (r.ok) {
      const { revalidatePath } = await import("next/cache");
      revalidatePath("/app/clock");
      revalidatePath("/app/pay");
    }
    return r;
  }
  return { ok: true };
}
