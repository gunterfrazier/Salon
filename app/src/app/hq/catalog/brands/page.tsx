import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";
import { hasRole } from "@/lib/hq/roles";
import { dollars } from "@/lib/hairvana/catalog";
import { createAdminClient } from "@/lib/supabase/admin";
import CatalogNav from "../CatalogNav";
import BrandsEditor from "./BrandsEditor";

export const metadata = { title: "Brands and vendors" };
export const dynamic = "force-dynamic";

export default async function HqBrands() {
  const staff = await requireHq(["catalog", "orders", "warehouse", "finance"]);
  const db = createAdminClient();
  const [{ data: brands }, { data: vendors }, { data: counts }] = await Promise.all([
    db.from("hv_brands").select("*").order("house", { ascending: false }).order("name"),
    db.from("hv_vendors").select("*").order("name"),
    db.from("hv_products").select("brand_id"),
  ]);
  const n = new Map<string, number>();
  for (const c of counts ?? []) n.set(c.brand_id as string, (n.get(c.brand_id as string) ?? 0) + 1);
  return (
    <HqShell staff={staff} current="/hq/catalog">
      <main className="mx-auto max-w-5xl space-y-4 px-4 py-6">
        <h1 className="text-2xl font-semibold">Brands and vendors</h1>
        <CatalogNav current="/hq/catalog/brands" />
        <BrandsEditor
          canEdit={hasRole(staff.roles, ["catalog"])}
          brands={(brands ?? []).map((b) => ({ id: b.id as string, name: b.name as string, house: !!b.house, vendorId: (b.vendor_id as string) ?? "", about: (b.about as string) ?? "", minOrder: dollars(b.min_order_cents as number) === "0.00" ? "" : dollars(b.min_order_cents as number), licensedOnly: !!b.licensed_only, active: !!b.active, products: n.get(b.id as string) ?? 0 }))}
          vendors={(vendors ?? []).map((v) => ({ id: v.id as string, name: v.name as string, contactName: v.contact_name as string, email: v.email as string, phone: v.phone as string, terms: v.terms as string, leadDays: String(v.lead_days), dropShips: !!v.drop_ships, notes: v.notes as string, active: !!v.active }))}
        />
      </main>
    </HqShell>
  );
}
