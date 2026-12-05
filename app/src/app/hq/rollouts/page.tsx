import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";
import { guestFunnel, setupSummary } from "@/lib/platform/pilot";
import { loadRollouts } from "@/lib/rollout";
import { createAdminClient } from "@/lib/supabase/admin";
import { addDays, todayIn } from "@/lib/time/zone";
import PilotView from "../../app/admin/PilotView";

export const metadata = { title: "Rollouts" };
export const dynamic = "force-dynamic";

/** Turn new experiences off, on for pilot salons, or on for everyone, and watch how they do. */
export default async function HqRollouts() {
  const staff = await requireHq(["support"]);
  const db = createAdminClient();
  const since = addDays(todayIn("America/Chicago"), -30);
  const [{ data: salons }, rollouts, { data: setups }, { data: funnel }] = await Promise.all([
    db.from("businesses").select("id,name").order("name"),
    loadRollouts(db),
    db.from("salon_onboarding").select("business_id,step,started_at,completed_at,launched_at"),
    db.from("booking_funnel_daily").select("business_id,layout,step,count").gte("day", since),
  ]);
  const setupRows = (setups ?? []).map((r) => ({ businessId: r.business_id as string, step: r.step as string, startedAt: r.started_at as string, completedAt: r.completed_at as string | null, launchedAt: r.launched_at as string | null }));
  const funnelRows = (funnel ?? []) as { business_id: string; layout: string; step: string; count: number }[];
  const pilotIds = new Set(rollouts.guest_booking_layout.pilot);
  return (
    <HqShell staff={staff} current="/hq/rollouts">
      <main className="mx-auto max-w-4xl space-y-4 px-4 py-4">
        <h1 className="text-2xl font-semibold">Rollouts</h1>
        <PilotView
          salons={(salons ?? []).map((s) => ({ id: s.id as string, name: s.name as string }))}
          rollouts={rollouts}
          setup={setupSummary(setupRows)}
          setupBySalon={Object.fromEntries(setupRows.map((r) => [r.businessId, { step: r.step, completed: !!r.completedAt, launched: !!r.launchedAt }]))}
          funnel={{ photo: guestFunnel(funnelRows, "photo"), classic: guestFunnel(funnelRows, "classic"), pilotPhoto: guestFunnel(funnelRows.filter((r) => pilotIds.has(r.business_id)), "photo") }}
        />
      </main>
    </HqShell>
  );
}
