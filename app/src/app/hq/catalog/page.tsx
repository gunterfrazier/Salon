import Link from "next/link";
import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";
import { hasRole } from "@/lib/hq/roles";
import { CATEGORIES, categoryLabel, fmt, margin } from "@/lib/hairvana/catalog";
import { createAdminClient } from "@/lib/supabase/admin";
import CatalogNav from "./CatalogNav";

export const metadata = { title: "Catalog" };
export const dynamic = "force-dynamic";

type V = { sku: string; size_label: string; wholesale_cents: number; cost_cents: number | null; active: boolean };
type P = { id: string; name: string; category: string; professional: boolean; retail: boolean; store_dropship: boolean; hazmat: string; sds_path: string | null; active: boolean; hv_brands: { name: string; house: boolean } | null; hv_variants: V[]; hv_product_photos: { path: string }[] };

export default async function HqCatalog({ searchParams }: { searchParams: Promise<{ q?: string; brand?: string; cat?: string; show?: string }> }) {
  const staff = await requireHq(["catalog", "orders", "warehouse", "finance"]);
  const sp = await searchParams;
  const db = createAdminClient();
  let q = db.from("hv_products").select("id,name,category,professional,retail,store_dropship,hazmat,sds_path,active,hv_brands(name,house),hv_variants(sku,size_label,wholesale_cents,cost_cents,active),hv_product_photos(path)").order("name").limit(500);
  if (sp.brand) q = q.eq("brand_id", sp.brand);
  if (sp.cat) q = q.eq("category", sp.cat);
  if (sp.show !== "all") q = q.eq("active", true);
  if (sp.q) q = q.ilike("name", `%${sp.q.replace(/[%_]/g, "")}%`);
  const [{ data }, { data: brands }] = await Promise.all([q, db.from("hv_brands").select("id,name").order("name")]);
  let list = (data ?? []) as unknown as P[];
  if (sp.q && !list.length) {
    const { data: bySku } = await db.from("hv_variants").select("product_id").or(`sku.ilike.%${sp.q.replace(/[%_,()]/g, "")}%,upc.eq.${sp.q.replace(/\D/g, "") || "0"}`).limit(50);
    const ids = [...new Set((bySku ?? []).map((r) => r.product_id as string))];
    if (ids.length) list = ((await db.from("hv_products").select("id,name,category,professional,retail,store_dropship,hazmat,sds_path,active,hv_brands(name,house),hv_variants(sku,size_label,wholesale_cents,cost_cents,active),hv_product_photos(path)").in("id", ids)).data ?? []) as unknown as P[];
  }
  const pub = (path: string) => db.storage.from("hairvana").getPublicUrl(path).data.publicUrl;
  const canEdit = hasRole(staff.roles, ["catalog"]);
  const seesCost = hasRole(staff.roles, ["catalog", "finance"], "view");
  return (
    <HqShell staff={staff} current="/hq/catalog">
      <main className="mx-auto max-w-6xl space-y-4 px-4 py-6">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">Catalog</h1>
            <p className="text-sm text-muted">Everything Hairvana carries: our own line and other brands, for salons to use, resell, or sell from their online store.</p>
          </div>
          {canEdit && <Link href="/hq/catalog/new" className="rounded-full bg-foreground px-4 py-2 text-sm font-semibold text-background">New product</Link>}
        </header>
        <CatalogNav current="/hq/catalog" />
        <form action="/hq/catalog" className="flex flex-wrap gap-2 text-sm">
          <input name="q" defaultValue={sp.q ?? ""} placeholder="Name, SKU or UPC" aria-label="Search products" className="min-w-48 flex-1 rounded-xl border border-line bg-surface px-3 py-2" />
          <select name="brand" defaultValue={sp.brand ?? ""} aria-label="Brand" className="rounded-xl border border-line bg-surface px-3 py-2"><option value="">All brands</option>{(brands ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
          <select name="cat" defaultValue={sp.cat ?? ""} aria-label="Category" className="rounded-xl border border-line bg-surface px-3 py-2"><option value="">All categories</option>{CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select>
          <select name="show" defaultValue={sp.show ?? ""} aria-label="Show" className="rounded-xl border border-line bg-surface px-3 py-2"><option value="">Active</option><option value="all">Active and hidden</option></select>
          <button className="rounded-full border border-line px-4 py-2 font-semibold">Go</button>
        </form>
        {!list.length ? <p className="rounded-2xl border border-line bg-surface p-4 text-sm text-muted">{sp.q || sp.brand || sp.cat ? "No products match." : "No products yet. Add one, or import a vendor price list."}</p> : (
          <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
            {list.map((p) => {
              const vs = p.hv_variants.filter((v) => v.active);
              const low = vs.length ? Math.min(...vs.map((v) => v.wholesale_cents)) : null;
              const m = vs.map((v) => margin(v.cost_cents, v.wholesale_cents)).filter((x): x is number => x !== null);
              return (
                <li key={p.id}>
                  <Link href={`/hq/catalog/${p.id}`} className={`flex items-center gap-3 p-3 text-sm hover:bg-background ${p.active ? "" : "opacity-60"}`}>
                    {p.hv_product_photos[0] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={pub(p.hv_product_photos[0].path)} alt="" className="size-12 shrink-0 rounded-lg object-cover" />
                    ) : <span className="size-12 shrink-0 rounded-lg bg-background" aria-hidden />}
                    <span className="min-w-0 flex-1">
                      <span className="font-semibold">{p.name}</span>{p.hv_brands?.house && <span className="ml-2 rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-semibold">Hairvana</span>}
                      <span className="block text-xs text-muted">{p.hv_brands?.name} · {categoryLabel(p.category)} · {[p.professional && "Back bar", p.retail && "Retail", p.store_dropship && "Store drop-ship"].filter(Boolean).join(", ")} · {vs.length} size{vs.length === 1 ? "" : "s"}{p.hazmat !== "none" ? " · hazmat" : ""}{["color", "developer", "lightener", "texture", "sanitation"].includes(p.category) && !p.sds_path ? " · needs SDS" : ""}</span>
                    </span>
                    <span className="text-right text-xs"><span className="block font-semibold tabular-nums">{low !== null ? `from ${fmt(low)}` : "no price"}</span>{seesCost && m.length > 0 && <span className="text-muted">{Math.min(...m)}% margin</span>}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </HqShell>
  );
}
