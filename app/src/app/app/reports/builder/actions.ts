"use server";

import { revalidatePath } from "next/cache";
import { denied, getContext } from "@/lib/context";
import { cleanConfig } from "@/lib/reports/builder";
import { createAdminClient } from "@/lib/supabase/admin";

type Result = { ok: true } | { ok: false; error: string };
const RANGES = new Set(["week", "month", "last_month", "quarter", "year", "last_year"]);

/** Keep a report view: just for you, or shared with everyone who can see reports. */
export async function saveReport(name: string, raw: unknown, range: string, shared: boolean): Promise<Result> {
  const ctx = await getContext();
  const no = denied(ctx, "reports.view");
  if (no) return no;
  const n = name.replace(/\s+/g, " ").trim().slice(0, 80);
  if (!n) return { ok: false, error: "Name the report." };
  const c = cleanConfig(raw);
  if (!c) return { ok: false, error: "Pick what to show." };
  const { error } = await createAdminClient().from("saved_reports").insert({ business_id: ctx.business.id, owner_staff_id: ctx.staff.id, name: n, shared: !!shared, config: { ...c, range: RANGES.has(range) ? range : "month" } });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/app/reports/builder");
  return { ok: true };
}

export async function deleteReport(id: string): Promise<Result> {
  const ctx = await getContext();
  const db = createAdminClient();
  const { data: r } = await db.from("saved_reports").select("owner_staff_id").eq("business_id", ctx.business.id).eq("id", id).maybeSingle();
  if (!r) return { ok: true };
  if (r.owner_staff_id !== ctx.staff.id && ctx.staff.role !== "owner") return { ok: false, error: "Only the person who saved it (or the owner) can delete it." };
  const { error } = await db.from("saved_reports").delete().eq("id", id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/app/reports/builder");
  return { ok: true };
}
