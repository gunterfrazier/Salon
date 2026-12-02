import { StaffShell } from "@/components/StaffShell";
import { requirePermission } from "@/lib/context";
import { loadProducts } from "@/lib/data/inventory";
import { cleanMarkup, emptyMarkup } from "@/lib/inventory/markup";
import { createAdminClient } from "@/lib/supabase/admin";
import InventoryView from "./InventoryView";

export const metadata = { title: "Inventory" };
export const dynamic = "force-dynamic";

export default async function InventoryPage() {
  const ctx = await requirePermission("inventory.view");
  const manage = ctx.can("inventory.manage");
  const [products, { data: business }, { data: batches }] = await Promise.all([
    loadProducts(ctx.supabase, ctx.business.id),
    manage ? ctx.supabase.from("businesses").select("catalog_pricing").eq("id", ctx.business.id).maybeSingle() : Promise.resolve({ data: null }),
    manage ? createAdminClient().from("catalog_price_batches").select("id,created_at").eq("business_id", ctx.business.id).is("undone_at", null).order("created_at", { ascending: false }).limit(5) : Promise.resolve({ data: null }),
  ]);
  return (
    <StaffShell current="/app/inventory">
      <InventoryView forecast={ctx.has("inventory")} products={products} location={ctx.business.name} markup={manage ? cleanMarkup(business?.catalog_pricing) ?? emptyMarkup : undefined} batches={batches ?? []} can={{ manage: ctx.can("inventory.manage"), count: ctx.can("inventory.count"), order: ctx.can("inventory.order") }} />
    </StaffShell>
  );
}
