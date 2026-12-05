import Link from "next/link";
import { notFound } from "next/navigation";
import { StaffShell } from "@/components/StaffShell";
import { getContext } from "@/lib/context";
import { guestFunnel, setupSummary } from "@/lib/platform/pilot";
import { isPlatformAdmin, type Application } from "@/lib/platform/salons";
import { loadRollouts } from "@/lib/rollout";
import { createAdminClient } from "@/lib/supabase/admin";
import { addDays, todayIn } from "@/lib/time/zone";
import AdminView from "./AdminView";
import PilotView from "./PilotView";

export const metadata = { title: "Platform" };
export const dynamic = "force-dynamic";

/** Platform admin: salon requests, all salons, and the rollout pilot. */
export default async function AdminPage() {
  const ctx = await getContext();
  if (!isPlatformAdmin(ctx.user.email)) notFound();
  const db = createAdminClient();
  const since = addDays(todayIn("America/Chicago"), -30);
  const [{ data: apps }, { data: salons }, rollouts, { data: setups }, { data: funnel }, { data: demo }] = await Promise.all([
    db.from("salon_applications").select("*").order("created_at", { ascending: false }).limit(100),
    db.from("businesses").select("id,name,slug,status,listed,city,state,created_at,lat").order("created_at"),
    loadRollouts(db),
    db.from("salon_onboarding").select("business_id,step,started_at,completed_at,launched_at"),
    db.from("booking_funnel_daily").select("business_id,layout,step,count").gte("day", since),
    db.from("demo_rows").select("business_id").eq("tbl", "clients"),
  ]);
  const demoIds = new Set((demo ?? []).map((r) => r.business_id as string));
  const setupRows = (setups ?? []).map((r) => ({ businessId: r.business_id as string, step: r.step as string, startedAt: r.started_at as string, completedAt: r.completed_at as string | null, launchedAt: r.launched_at as string | null }));
  const funnelRows = (funnel ?? []) as { business_id: string; layout: string; step: string; count: number }[];
  const pilotIds = new Set(rollouts.guest_booking_layout.pilot);
  return (
    <StaffShell current="/app/admin">
      <p className="mx-auto mt-4 max-w-4xl rounded-xl border border-line bg-surface px-4 py-3 text-sm">Platform is moving to <strong>Chairvana HQ</strong> at hq.chairvana.app, with employee accounts and two-step sign-in. This page keeps working until then.</p>
      <nav className="mx-auto flex max-w-5xl justify-end px-4 pt-4"><Link href="/app/admin/app-feedback" className="rounded-full border border-line px-4 py-2 text-sm font-semibold">App feedback from client surveys</Link></nav>
      <AdminView
        mySalon={ctx.business.id}
        applications={(apps ?? []) as (Application & { decision_note: string | null; business_id: string | null })[]}
        salons={(salons ?? []).map((s) => ({ id: s.id, name: s.name, slug: s.slug, status: s.status, listed: s.listed, place: [s.city, s.state].filter(Boolean).join(", "), located: s.lat != null, demo: demoIds.has(s.id) }))}
      >
        <PilotView
          salons={(salons ?? []).map((s) => ({ id: s.id as string, name: s.name as string }))}
          rollouts={rollouts}
          setup={setupSummary(setupRows)}
          setupBySalon={Object.fromEntries(setupRows.map((r) => [r.businessId, { step: r.step, completed: !!r.completedAt, launched: !!r.launchedAt }]))}
          funnel={{
            photo: guestFunnel(funnelRows, "photo"),
            classic: guestFunnel(funnelRows, "classic"),
            pilotPhoto: guestFunnel(funnelRows.filter((r) => pilotIds.has(r.business_id)), "photo"),
          }}
        />
      </AdminView>
    </StaffShell>
  );
}
