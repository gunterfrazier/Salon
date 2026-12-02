import Link from "next/link";
import { StaffShell } from "@/components/StaffShell";
import { requirePermission } from "@/lib/context";
import { loadProducts } from "@/lib/data/inventory";
import { catalogType, salesProductLabel } from "@/lib/inventory/stock";
import { FORMATS } from "@/lib/print/labels";
import LabelsView from "./LabelsView";

export const metadata = { title: "Labels & signs" };
export const dynamic = "force-dynamic";

/** Pick products and a format: price stickers, label-printer labels, shelf tags, placards, tent cards, hanging signs. */
export default async function LabelsPage() {
  const ctx = await requirePermission(["inventory.manage", "inventory.view", "sell"]);
  const products = (await loadProducts(ctx.supabase, ctx.business.id)).filter((p) => !p.archived);
  return (
    <StaffShell current="/app/inventory">
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-4">
        <p className="text-sm"><Link href="/app/inventory" className="underline">← Inventory</Link></p>
        <header>
          <h1 className="font-display text-3xl">Labels &amp; signs</h1>
          <p className="text-sm text-muted">Price stickers and shelf tags with barcodes your scanner reads, and placards, counter tents and hanging signs for displays.</p>
        </header>
        <LabelsView
          formats={Object.entries(FORMATS).map(([key, f]) => ({ key, label: f.label, hint: f.hint }))}
          products={products.map((p) => ({
            id: p.id, label: salesProductLabel(p), priced: p.priceCents !== null, hasCode: !!(p.barcode || p.sku),
            retail: catalogType(p) !== "professional", listed: !!p.storefrontListed,
          }))}
        />
      </main>
    </StaffShell>
  );
}
