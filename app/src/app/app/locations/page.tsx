import { AppNav } from "@/components/AppNav";
import { requirePermission } from "@/lib/context";
import { loadGroup, ownedSalons, summarize } from "@/lib/locations/server";
import { createAdminClient } from "@/lib/supabase/admin";
import LocationsView from "./LocationsView";

export const metadata = { title: "Locations" };
export const dynamic = "force-dynamic";

/** Several locations under one owner: linked at the top, separate day to day. */
export default async function LocationsPage() {
  const ctx = await requirePermission("team.manage");
  const db = createAdminClient();
  const [group, owned] = await Promise.all([loadGroup(db, ctx.business.id), ownedSalons(db, ctx.user.id)]);
  const ownedIds = new Set(owned.map((o) => o.id));
  const members = group ? group.members.filter((id) => ownedIds.has(id) || id === ctx.business.id) : [ctx.business.id];
  const summaries = await summarize(db, members);
  const linkable = owned.filter((o) => !members.includes(o.id) && (!o.group_id || o.group_id !== group?.id));
  return (
    <>
      <AppNav current="/app/locations" businessName={ctx.business.name} />
      <LocationsView
        isOwner={ctx.staff.role === "owner"}
        current={ctx.business.id}
        groupName={group?.name ?? ctx.business.name}
        grouped={!!group}
        locations={summaries}
        linkable={linkable.map((l) => ({ id: l.id, name: l.name, elsewhere: !!l.group_id }))}
      />
    </>
  );
}
