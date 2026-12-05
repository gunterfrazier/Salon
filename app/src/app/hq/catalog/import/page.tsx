import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";
import CatalogNav from "../CatalogNav";
import ImportView from "./ImportView";

export const metadata = { title: "Import a price list" };
export const dynamic = "force-dynamic";

export default async function HqImport() {
  const staff = await requireHq(["catalog"]);
  return (
    <HqShell staff={staff} current="/hq/catalog">
      <main className="mx-auto max-w-5xl space-y-4 px-4 py-6">
        <h1 className="text-2xl font-semibold">Import a price list</h1>
        <CatalogNav current="/hq/catalog/import" />
        <p className="text-sm text-muted">A vendor&rsquo;s spreadsheet saved as CSV, one row per size. Needed columns: Brand, Product, SKU, Wholesale. Optional: Category, UPC, Size, Color, Case pack, Cost, Case price, MSRP, MAP. New brands and products are added; SKUs already in the catalog get the new prices. You&rsquo;ll see every line before anything changes.</p>
        <ImportView />
      </main>
    </HqShell>
  );
}
