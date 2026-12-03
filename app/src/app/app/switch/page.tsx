import { StaffPageHeader } from "@/components/StaffPageHeader";
import Link from "next/link";
import { StaffShell } from "@/components/StaffShell";
import { getContext } from "@/lib/context";
import { roleLabel } from "@/lib/auth/permissions";
import { membershipsOf } from "@/lib/setup/bootstrap";
import SwitchList from "./SwitchList";

export const metadata = { title: "Switch" };
export const dynamic = "force-dynamic";

/** Every salon (and your own business) you can work in. */
export default async function SwitchPage() {
  const ctx = await getContext();
  const mine = await membershipsOf(ctx.user.id);
  return (
    <StaffShell current="/app/switch">
      <main className="mx-auto max-w-2xl space-y-4 px-4 py-4">
        <StaffPageHeader title="Your salons" description="One sign-in for every place you work. Each keeps its own clients, calendar and money." />
        <SwitchList
          current={ctx.business.id}
          items={[...mine]
            .sort((a, b) => (a.group ?? a.name).localeCompare(b.group ?? b.name) || a.name.localeCompare(b.name))
            .map((m) => ({ id: m.businessId, name: m.name, detail: `${m.group && m.group !== m.name ? `${m.group} · ` : ""}${m.kind === "solo" ? "Your own business" : roleLabel(m.role)}${m.status === "pending" ? " · online booking not open yet" : ""}` }))}
        />
        <p className="text-sm text-muted">Work at another salon on Chairvana? <Link href="/app/join-salon" className="underline">Join a salon</Link> with their code, or ask them to add you.</p>
      </main>
    </StaffShell>
  );
}
