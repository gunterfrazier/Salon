import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { salonPrice } from "./catalog";
import { loadAccount } from "./server";
import { lotsBy, reservedBy } from "./stock";
import { storePrice } from "./store";

export interface DirectProduct {
  variantId: string; productId: string; sku: string; name: string; brand: string; size: string; description: string;
  photo: string | null; priceCents: number; inStock: boolean;
}

type V = { id: string; sku: string; size_label: string; color_label: string; map_cents: number | null; msrp_cents: number | null; wholesale_cents: number; case_cents: number | null; case_pack: number; sale_cents: number | null; sale_starts: string | null; sale_ends: string | null; active: boolean; hv_products: { id: string; name: string; description: string; active: boolean; store_dropship: boolean; fulfilled_by: string; hv_brands: { name: string; active: boolean } | null; hv_product_photos: { path: string; sort: number }[] } | null };
const SELECT = "id,sku,size_label,color_label,map_cents,msrp_cents,wholesale_cents,case_cents,case_pack,sale_cents,sale_starts,sale_ends,active,hv_products!inner(id,name,description,active,store_dropship,fulfilled_by,hv_brands(name,active),hv_product_photos(path,sort))";
const sellable = (v: V) => v.active && v.map_cents !== null && !!v.hv_products?.active && !!v.hv_products.store_dropship && v.hv_products.hv_brands?.active !== false;

/** Units Hairvana can ship now, by size (vendor-shipped sizes always count as available). */
async function availability(db: SupabaseClient, vs: V[]) {
  const ids = vs.filter((v) => v.hv_products?.fulfilled_by !== "vendor").map((v) => v.id);
  const [lots, reserved] = await Promise.all([ids.length ? lotsBy(db, ids) : Promise.resolve(new Map()), reservedBy(db)]);
  return (v: V) => v.hv_products?.fulfilled_by === "vendor" || (lots.get(v.id) ?? []).reduce((a: number, l: { on_hand: number }) => a + l.on_hand, 0) - (reserved.get(v.id) ?? 0) > 0;
}

/** The Hairvana products a salon lists in its online store, at its prices. */
export async function directStorefront(db: SupabaseClient, businessId: string): Promise<DirectProduct[]> {
  const { data } = await db.from("hv_store_listings").select(`price_cents,hv_variants!inner(${SELECT})`).eq("business_id", businessId).eq("active", true).limit(300);
  const rows = (data ?? []).map((r) => ({ price: r.price_cents as number, v: r.hv_variants as unknown as V })).filter((r) => sellable(r.v));
  const ok = await availability(db, rows.map((r) => r.v));
  const pub = (p: string) => db.storage.from("hairvana").getPublicUrl(p).data.publicUrl;
  return rows.map(({ price, v }) => {
    const p = v.hv_products!;
    const photo = [...p.hv_product_photos].sort((a, b) => a.sort - b.sort)[0];
    return { variantId: v.id, productId: p.id, sku: v.sku, name: p.name, brand: p.hv_brands?.name ?? "", size: [v.size_label, v.color_label].filter(Boolean).join(" · "), description: p.description.slice(0, 300), photo: photo ? pub(photo.path) : null, priceCents: storePrice(price, v.map_cents), inStock: ok(v) };
  }).sort((a, b) => a.brand.localeCompare(b.brand) || a.name.localeCompare(b.name));
}

export interface ListingRow {
  variantId: string; name: string; brand: string; size: string; sku: string;
  minimum: number; suggested: number | null; wholesale: number; listed: number | null; active: boolean;
}

/** Everything a salon can list, with its wholesale cost and any current listing. */
export async function listingCatalog(db: SupabaseClient, businessId: string, today: string): Promise<ListingRow[]> {
  const [{ data }, { data: mine }, acct] = await Promise.all([
    db.from("hv_variants").select(SELECT).eq("active", true).eq("hv_products.store_dropship", true).not("map_cents", "is", null).limit(1000),
    db.from("hv_store_listings").select("variant_id,price_cents,active").eq("business_id", businessId),
    loadAccount(db, businessId),
  ]);
  const byV = new Map((mine ?? []).map((l) => [l.variant_id as string, l]));
  return ((data ?? []) as unknown as V[]).filter(sellable).map((v) => {
    const l = byV.get(v.id);
    return {
      variantId: v.id, name: v.hv_products!.name, brand: v.hv_products!.hv_brands?.name ?? "", size: [v.size_label, v.color_label].filter(Boolean).join(" · "), sku: v.sku,
      minimum: v.map_cents!, suggested: v.msrp_cents, wholesale: salonPrice(v, { tierBp: acct.tierBp, override: acct.overrides.get(v.id) ?? null, today }),
      listed: l ? (l.price_cents as number) : null, active: !!l?.active,
    };
  }).sort((a, b) => a.brand.localeCompare(b.brand) || a.name.localeCompare(b.name));
}

/** Prices a client's cart against a salon's listings (server-side; never trusts the browser). */
export async function priceDirectCart(db: SupabaseClient, businessId: string, cart: { variantId: string; qty: number }[], today: string) {
  const ids = cart.map((c) => c.variantId);
  const [{ data }, acct] = await Promise.all([
    db.from("hv_store_listings").select(`price_cents,active,hv_variants!inner(${SELECT},upc)`).eq("business_id", businessId).in("variant_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]),
    loadAccount(db, businessId),
  ]);
  const rows = new Map((data ?? []).map((r) => [(r.hv_variants as unknown as V).id, { price: r.price_cents as number, active: r.active as boolean, v: r.hv_variants as unknown as V & { upc: string | null } }]));
  const ok = await availability(db, [...rows.values()].map((r) => r.v));
  const lines = [];
  for (const c of cart) {
    const r = rows.get(c.variantId);
    const qty = Math.max(0, Math.min(20, Math.round(c.qty)));
    if (!qty) continue;
    if (!r || !r.active || !sellable(r.v)) return { error: "Something in your bag is no longer for sale. Remove it and try again." } as const;
    if (!ok(r.v)) return { error: `${r.v.hv_products!.name} just sold out.` } as const;
    const unit = storePrice(r.price, r.v.map_cents);
    lines.push({ variant_id: r.v.id, sku: r.v.sku, name: `${r.v.hv_products!.hv_brands?.name ?? ""} ${r.v.hv_products!.name}`.trim(), size_label: [r.v.size_label, r.v.color_label].filter(Boolean).join(" · "), upc: r.v.upc, qty, unit_cents: unit, line_cents: unit * qty, taxable: true, wholesale_cents: salonPrice(r.v, { tierBp: acct.tierBp, override: acct.overrides.get(r.v.id) ?? null, today }) });
  }
  if (!lines.length) return { error: "Your bag is empty." } as const;
  return { lines } as const;
}
