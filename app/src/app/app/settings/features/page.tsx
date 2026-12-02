import { redirect } from "next/navigation";
import { StaffShell } from "@/components/StaffShell";
import { getContext } from "@/lib/context";
import { FEATURES, cleanFeatures, resolveFeatures } from "@/lib/features/catalog";
import { setupFacts } from "@/lib/features/facts";
import { requirementsFor } from "@/lib/features/readiness";
import { createAdminClient } from "@/lib/supabase/admin";
import FeaturesForm from "./FeaturesForm";

export const metadata = { title: "Features" };
export const dynamic = "force-dynamic";

/** The owner picks which parts of Chairvana the salon uses. */
export default async function FeaturesPage() {
  const ctx = await getContext();
  if (ctx.staff.role !== "owner") redirect("/app/today?denied=1");
  const db = createAdminClient();
  const [facts, group] = await Promise.all([
    setupFacts(db, ctx.business.id),
    ctx.business.group_id ? db.from("salon_groups").select("name,feature_defaults").eq("id", ctx.business.group_id).single().then((r) => r.data) : null,
  ]);
  const groupOn = group ? [...resolveFeatures(group.feature_defaults, null)] : null;
  const own = cleanFeatures(ctx.business.features);
  return (
    <StaffShell current="/app/settings/features">
      <FeaturesForm
        features={FEATURES.map((f) => ({
          key: f.key,
          group: f.group,
          label: f.label,
          hint: f.hint,
          requires: ((f as { requires?: readonly string[] }).requires ?? []) as string[],
          needs: requirementsFor(f.key, facts).filter((r) => !r.done).map((r) => ({ label: r.label, href: r.href })),
        }))}
        on={[...ctx.features]}
        legacy={ctx.legacyFeatures}
        group={group && groupOn ? { name: group.name as string, on: groupOn, overrides: own ? Object.keys(own).length : 0 } : null}
      />
    </StaffShell>
  );
}
