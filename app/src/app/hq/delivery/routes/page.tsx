import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import DeliveryNav from "../DeliveryNav";
import RoutesEditor from "./RoutesEditor";

export const metadata = { title: "Delivery routes" };
export const dynamic = "force-dynamic";

export default async function DeliveryRoutes() {
  const staff = await requireHq(["orders", "warehouse"]);
  const db = createAdminClient();
  const [{ data: routes }, { data: drivers }, { data: accts }, { data: salons }] = await Promise.all([
    db.from("hv_routes").select("id,name,weekdays,driver_id,cutoff,active").order("name"),
    db.from("hq_staff").select("id,name,roles").eq("active", true).order("name"),
    db.from("hv_accounts").select("business_id,route_id,route_stop,local_delivery"),
    db.from("businesses").select("id,name,city,state").order("name").limit(2000),
  ]);
  const byBiz = new Map((accts ?? []).map((a) => [a.business_id as string, a]));
  return (
    <HqShell staff={staff} current="/hq/delivery">
      <main className="mx-auto max-w-4xl space-y-4 px-4 py-6">
        <h1 className="text-2xl font-semibold">Delivery routes</h1>
        <DeliveryNav current="/hq/delivery/routes" manage />
        <RoutesEditor
          canEdit={staff.roles.some((r) => r === "owner" || r === "orders")}
          routes={(routes ?? []).map((r) => ({ id: r.id, name: r.name, weekdays: r.weekdays as number[], driverId: r.driver_id, cutoff: r.cutoff, active: r.active }))}
          drivers={(drivers ?? []).filter((d) => (d.roles as string[]).some((r) => ["driver", "owner", "warehouse", "orders"].includes(r))).map((d) => ({ id: d.id, name: d.name }))}
          salons={(salons ?? []).map((b) => ({ id: b.id, name: b.name, place: [b.city, b.state].filter(Boolean).join(", "), routeId: (byBiz.get(b.id)?.route_id as string | null) ?? null, stop: (byBiz.get(b.id)?.route_stop as number) ?? 0 }))}
        />
      </main>
    </HqShell>
  );
}
