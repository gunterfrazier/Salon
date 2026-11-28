"use server";

import { revalidatePath } from "next/cache";
import { denied, getContext } from "@/lib/context";
import { cleanPolicyScope, type PolicyScope } from "@/lib/staff/sharing";

/** Which stylists (commission/hourly, booth renters, or both) each salon policy covers. */
export async function savePolicyScope(raw: PolicyScope): Promise<{ ok: true } | { ok: false; error: string }> {
  const ctx = await getContext();
  const no = denied(ctx, "settings.payments");
  if (no) return no;
  const { error } = await ctx.supabase.from("businesses").update({ policy_scope: cleanPolicyScope(raw) }).eq("id", ctx.business.id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/app", "layout");
  return { ok: true };
}
