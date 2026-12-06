import Link from "next/link";
import { notFound } from "next/navigation";
import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";
import { hasRole } from "@/lib/hq/roles";
import { dollars } from "@/lib/hairvana/catalog";
import { createAdminClient } from "@/lib/supabase/admin";
import ProductEditor from "./ProductEditor";

export const metadata = { title: "Product" };
export const dynamic = "force-dynamic";

export default async function HqProduct({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireHq(["catalog", "orders", "warehouse", "finance"]);
  const { id } = await params;
  const isNew = id === "new";
  if (!isNew && !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = createAdminClient();
  const [{ data: brands }, prod] = await Promise.all([
    db.from("hv_brands").select("id,name,house").order("name"),
    isNew ? Promise.resolve({ data: null }) : db.from("hv_products").select("*,hv_variants(*),hv_product_photos(id,path,sort)").eq("id", id).maybeSingle(),
  ]);
  if (!isNew && !prod.data) notFound();
  const p = prod.data as (Record<string, unknown> & { hv_variants: Record<string, unknown>[]; hv_product_photos: { id: string; path: string; sort: number }[] }) | null;
  const pub = (path: string) => db.storage.from("hairvana").getPublicUrl(path).data.publicUrl;
  const canEdit = hasRole(staff.roles, ["catalog"]);
  const seesCost = hasRole(staff.roles, ["catalog", "finance"], "view");
  const s = (x: unknown) => (x === null || x === undefined ? "" : String(x));
  return (
    <HqShell staff={staff} current="/hq/catalog">
      <main className="mx-auto max-w-6xl space-y-4 px-4 py-6">
        <nav><Link href="/hq/catalog" className="text-sm font-semibold underline">Catalog</Link></nav>
        {!brands?.length ? (
          <p className="rounded-2xl border border-line bg-surface p-4 text-sm">Add a brand first under <Link className="font-semibold underline" href="/hq/catalog/brands">Brands and vendors</Link> (Hairvana is one).</p>
        ) : (
          <ProductEditor
            id={isNew ? null : id}
            canEdit={canEdit}
            seesCost={seesCost}
            brands={(brands ?? []).map((b) => ({ id: b.id as string, name: b.name as string, house: !!b.house }))}
            initial={{
              brandId: s(p?.brand_id) || ((brands ?? []).find((b) => b.house)?.id as string) || (brands![0].id as string),
              name: s(p?.name), description: s(p?.description), category: s(p?.category) || "care",
              professional: p ? !!p.professional : true, retail: p ? !!p.retail : false, storeDropship: p ? !!p.store_dropship : false,
              hazmat: s(p?.hazmat) || "none", ingredients: s(p?.ingredients), active: p ? !!p.active : true, fulfilledBy: p?.fulfilled_by === "vendor" ? "vendor" : "warehouse",
            }}
            variants={(p?.hv_variants ?? []).sort((a, b) => Number(a.sort) - Number(b.sort)).map((v) => ({
              id: v.id as string, sku: s(v.sku), upc: s(v.upc), size: s(v.size_label), color: s(v.color_label), casePack: s(v.case_pack), weightOz: s(v.weight_oz),
              cost: seesCost ? dollars(v.cost_cents as number | null) : "", wholesale: dollars(v.wholesale_cents as number), casePrice: dollars(v.case_cents as number | null),
              sale: dollars(v.sale_cents as number | null), saleStarts: s(v.sale_starts), saleEnds: s(v.sale_ends), msrp: dollars(v.msrp_cents as number | null), map: dollars(v.map_cents as number | null), active: !!v.active,
            }))}
            photos={(p?.hv_product_photos ?? []).sort((a, b) => a.sort - b.sort).map((ph) => ({ id: ph.id, url: pub(ph.path) }))}
            sdsUrl={p?.sds_path ? pub(p.sds_path as string) : null}
          />
        )}
      </main>
    </HqShell>
  );
}
