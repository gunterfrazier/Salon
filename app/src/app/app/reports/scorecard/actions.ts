"use server";

import { revalidatePath } from "next/cache";
import { recordAudit } from "@/lib/audit/audit";
import { getContext } from "@/lib/context";
import { kpiByKey } from "@/lib/reports/kpis";
import { parseTarget, SCORECARD_KEYS } from "@/lib/reports/scorecard";
import { createAdminClient } from "@/lib/supabase/admin";

/** Set or clear one metric's target. Owners and managers only. */
export async function saveTarget(key: string, raw: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const ctx = await getContext();
  if (ctx.staff.role !== "owner" && ctx.staff.role !== "manager") return { ok: false, error: "Only owners and managers set targets." };
  const def = kpiByKey(key);
  if (!def || !(SCORECARD_KEYS as readonly string[]).includes(key)) return { ok: false, error: "Unknown metric." };
  const t = parseTarget(def, raw);
  if (t === "invalid") return { ok: false, error: def.unit === "percent" ? "Use a percent from 0 to 100." : "Use a number, 0 or more." };
  const db = createAdminClient();
  const { data: before } = await db.from("kpi_targets").select("target").eq("business_id", ctx.business.id).eq("kpi_key", key).maybeSingle();
  const { error } = t === null
    ? await db.from("kpi_targets").delete().eq("business_id", ctx.business.id).eq("kpi_key", key)
    : await db.from("kpi_targets").upsert({ business_id: ctx.business.id, kpi_key: key, target: t, set_by: ctx.staff.id, set_at: new Date().toISOString() });
  if (error) return { ok: false, error: error.message };
  await recordAudit(db, { businessId: ctx.business.id, actorStaffId: ctx.staff.id, actorUserId: ctx.user.id, action: "reports.target_changed", subjectType: "kpi", subjectId: key, before: { target: before ? Number(before.target) : null }, after: { target: t } });
  revalidatePath("/app/reports/scorecard");
  return { ok: true };
}
