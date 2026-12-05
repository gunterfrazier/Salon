import { StaffShell } from "@/components/StaffShell";
import { requirePermission } from "@/lib/context";
import { reorderSuggestions } from "@/lib/hairvana/orders";
import { loadAccount, shopCatalog } from "@/lib/hairvana/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIn } from "@/lib/time/zone";
import ShopView from "./ShopView";
import SuppliesNav from "./SuppliesNav";

export const metadata = { title: "Supplies" };
export const dynamic = "force-dynamic";

/** Order supplies from Hairvana at the salon's prices, with reorder suggestions from low stock. */
export default async function SuppliesPage() {
  const ctx = await requirePermission("inventory.order");
  const db = createAdminClient();
  const acct = await loadAccount(db, ctx.business.id);
  const [catalog, { data: products }] = await Promise.all([
    shopCatalog(db, acct, todayIn(ctx.business.timezone)),
    ctx.supabase.from("products").select("name,barcode,sku,on_hand,min_qty,max_qty").eq("business_id", ctx.business.id).eq("archived", false).not("min_qty", "is", null),
  ]);
  const sizes = catalog.flatMap((p) => p.sizes.map((s) => ({ id: s.id, sku: s.sku, upc: null as string | null })));
  // UPCs are only needed here to match the salon's own barcodes.
  const { data: upcs } = sizes.length ? await db.from("hv_variants").select("id,upc").in("id", sizes.map((s) => s.id)).not("upc", "is", null) : { data: [] };
  const upc = new Map((upcs ?? []).map((u) => [u.id as string, u.upc as string]));
  const suggestions = reorderSuggestions((products ?? []).map((p) => ({ name: p.name as string, barcode: p.barcode as string | null, sku: p.sku as string | null, on_hand: Number(p.on_hand), min_qty: p.min_qty === null ? null : Number(p.min_qty), max_qty: p.max_qty === null ? null : Number(p.max_qty) })), sizes.map((s) => ({ ...s, upc: upc.get(s.id) ?? null })));
  return (
    <StaffShell current="/app/supplies">
      <main className="mx-auto max-w-6xl space-y-4 px-4 py-5">
        <header>
          <h1 className="text-2xl font-semibold">Supplies</h1>
          <p className="text-sm text-muted">Order from Hairvana: back bar, color and retail for your shelves, at your salon&rsquo;s prices{acct.tierBp ? ` (${acct.tierName}, ${acct.tierBp / 100}% off wholesale)` : ""}.</p>
        </header>
        <SuppliesNav current="/app/supplies" />
        {!catalog.length ? <p className="rounded-2xl border border-line bg-surface p-4 text-sm text-muted">The Hairvana catalog is being stocked. Check back soon.</p> : <ShopView businessId={ctx.business.id} products={catalog} suggestions={suggestions} />}
      </main>
    </StaffShell>
  );
}
