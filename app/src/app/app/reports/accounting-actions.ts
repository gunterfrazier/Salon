"use server";

import { revalidatePath } from "next/cache";
import { denied, getContext } from "@/lib/context";
import { cleanAccounts, type JournalAccounts } from "@/lib/reports/journal";

/** The account names the QuickBooks journal uses (they must match the salon's chart of accounts). */
export async function saveAccounts(raw: JournalAccounts): Promise<{ ok: true } | { ok: false; error: string }> {
  const ctx = await getContext();
  const no = denied(ctx, "settings.payments");
  if (no) return no;
  const { error } = await ctx.supabase.from("businesses").update({ accounting: cleanAccounts(raw as unknown as Record<string, unknown>) }).eq("id", ctx.business.id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/app/reports");
  return { ok: true };
}
