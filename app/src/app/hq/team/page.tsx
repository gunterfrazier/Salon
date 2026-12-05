import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";
import { HQ_ROLES } from "@/lib/hq/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import TeamView from "./TeamView";

export const metadata = { title: "Employees" };
export const dynamic = "force-dynamic";

/** Owners invite employees, set their roles, and turn accounts off. */
export default async function HqTeam() {
  const staff = await requireHq(["owner"]);
  const db = createAdminClient();
  const { data } = await db.from("hq_staff").select("id,email,name,roles,active,auth_user_id,created_at,last_seen_at").order("active", { ascending: false }).order("name");
  const people = await Promise.all((data ?? []).map(async (p) => {
    let twoStep = false;
    if (p.auth_user_id) {
      const { data: f } = await db.auth.admin.mfa.listFactors({ userId: p.auth_user_id as string });
      twoStep = (f?.factors ?? []).some((x) => x.status === "verified");
    }
    return { id: p.id as string, email: p.email as string, name: (p.name as string) ?? "", roles: (p.roles as string[]) ?? [], active: !!p.active, joined: !!p.auth_user_id, twoStep, lastSeen: (p.last_seen_at as string | null) ?? null };
  }));
  return (
    <HqShell staff={staff} current="/hq/team">
      <main className="mx-auto max-w-5xl space-y-5 px-4 py-6">
        <header>
          <h1 className="text-2xl font-semibold">Employees</h1>
          <p className="text-sm text-muted">Only people listed here can sign in to HQ, each with two-step sign-in. Turning an account off ends its access at once. Use work email addresses: an HQ login shares its password with any salon login on the same email.</p>
        </header>
        <TeamView me={staff.id} people={people} roles={HQ_ROLES} />
      </main>
    </HqShell>
  );
}
