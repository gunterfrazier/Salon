import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";
import type { Application } from "@/lib/platform/salons";
import { createAdminClient } from "@/lib/supabase/admin";
import AdminView from "../../app/admin/AdminView";

export const metadata = { title: "Salons" };
export const dynamic = "force-dynamic";

/** Salon requests and every salon (approve, decline, suspend, demo data). */
export default async function HqSalons() {
  const staff = await requireHq(["support", "finance", "orders"]);
  const db = createAdminClient();
  const [{ data: apps }, { data: salons }, { data: demo }] = await Promise.all([
    db.from("salon_applications").select("*").order("created_at", { ascending: false }).limit(100),
    db.from("businesses").select("id,name,slug,status,listed,city,state,created_at,lat").order("created_at"),
    db.from("demo_rows").select("business_id").eq("tbl", "clients"),
  ]);
  const demoIds = new Set((demo ?? []).map((r) => r.business_id as string));
  return (
    <HqShell staff={staff} current="/hq/salons">
      <AdminView
        title="Salons"
        detailBase="/hq/salons"
        mySalon=""
        applications={(apps ?? []) as (Application & { decision_note: string | null; business_id: string | null })[]}
        salons={(salons ?? []).map((s) => ({ id: s.id, name: s.name, slug: s.slug, status: s.status, listed: s.listed, place: [s.city, s.state].filter(Boolean).join(", "), located: s.lat != null, demo: demoIds.has(s.id) }))}
      />
    </HqShell>
  );
}
