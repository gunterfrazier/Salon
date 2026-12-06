import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { salonPrice } from "./catalog";
import type { Account, CartVariant, Settings } from "./orders";

export async function loadAccount(db: SupabaseClient, businessId: string): Promise<Account & { shipTo: Record<string, string> | null; tierName: string; route: { id: string; name: string; weekdays: number[]; cutoff: string } | null }> {
  const [{ data: a }, { data: def }, { data: special }, { data: certs }, credit] = await Promise.all([
    db.from("hv_accounts").select("tier_id,terms,credit_limit_cents,tax_rate_bp,on_hold,local_delivery,ship_to,hv_price_tiers(name,discount_bp),hv_routes(id,name,weekdays,cutoff,active)").eq("business_id", businessId).maybeSingle(),
    db.from("hv_price_tiers").select("name,discount_bp").eq("is_default", true).maybeSingle(),
    db.from("hv_salon_prices").select("variant_id,price_cents").eq("business_id", businessId),
    db.from("hv_tax_certs").select("expires_on").eq("business_id", businessId).eq("status", "approved"),
    creditBalance(db, businessId),
  ]);
  const r = a?.hv_routes as unknown as { id: string; name: string; weekdays: number[]; cutoff: string; active: boolean } | null;
  const route = r?.active && r.weekdays.length ? { id: r.id, name: r.name, weekdays: r.weekdays, cutoff: r.cutoff } : null;
  const tier = (a?.hv_price_tiers as unknown as { name: string; discount_bp: number } | null) ?? def;
  const today = new Date().toISOString().slice(0, 10);
  return {
    tierBp: tier?.discount_bp ?? 0,
    tierName: tier?.name ?? "Standard",
    overrides: new Map((special ?? []).map((s) => [s.variant_id as string, s.price_cents as number])),
    taxRateBp: (a?.tax_rate_bp as number) ?? 0,
    resaleExempt: (certs ?? []).some((c) => !c.expires_on || (c.expires_on as string) >= today),
    terms: ((a?.terms as Account["terms"]) ?? "none"),
    creditLimitCents: (a?.credit_limit_cents as number) ?? 0,
    onHold: !!a?.on_hold,
    localDelivery: !!a?.local_delivery || !!route,
    route,
    creditCents: credit,
    shipTo: (a?.ship_to as Record<string, string> | null) ?? null,
  };
}

export async function loadSettings(db: SupabaseClient): Promise<Settings & { pickupAddress: string; pickupHours: string; orderEmail: string; storeShipCents: number; storeFreeOverCents: number }> {
  const { data } = await db.from("hv_settings").select("*").maybeSingle();
  return { freeShipOverCents: data?.free_ship_over_cents ?? 15000, flatShipCents: data?.flat_ship_cents ?? 1295, deliveryCents: data?.delivery_cents ?? 0, pickupAddress: data?.pickup_address ?? "", pickupHours: data?.pickup_hours ?? "", orderEmail: data?.order_email ?? "", storeShipCents: data?.store_ship_cents ?? 795, storeFreeOverCents: data?.store_free_over_cents ?? 7500 };
}

type Row = { id: string; sku: string; upc: string | null; size_label: string; color_label: string; case_pack: number; wholesale_cents: number; case_cents: number | null; sale_cents: number | null; sale_starts: string | null; sale_ends: string | null; msrp_cents: number | null; cost_cents: number | null; active: boolean; sort: number; hv_products: { id: string; name: string; active: boolean; professional: boolean; retail: boolean; hv_brands: { name: string; active: boolean; licensed_only: boolean } | null } | null };

/** Sizes by id, ready to price (products and brands must be active). */
export async function loadCartVariants(db: SupabaseClient, ids: string[]): Promise<Map<string, CartVariant>> {
  if (!ids.length) return new Map();
  const { data } = await db.from("hv_variants").select("id,sku,upc,size_label,color_label,case_pack,wholesale_cents,case_cents,sale_cents,sale_starts,sale_ends,msrp_cents,cost_cents,active,sort,hv_products(id,name,active,professional,retail,hv_brands(name,active,licensed_only))").in("id", ids.slice(0, 200));
  const m = new Map<string, CartVariant>();
  for (const r of (data ?? []) as unknown as Row[]) {
    const p = r.hv_products;
    const label = [p?.hv_brands?.name, p?.name, [r.size_label, r.color_label].filter(Boolean).join(" ")].filter(Boolean).join(" · ");
    m.set(r.id, { ...r, name: label, retailOnly: !!p?.retail && !p?.professional, active: r.active && !!p?.active && !!p?.hv_brands?.active });
  }
  return m;
}

export interface ShopProduct {
  id: string; name: string; brand: string; house: boolean; category: string; description: string; photo: string | null; hazmat: string; sds: string | null;
  professional: boolean; retail: boolean;
  sizes: { id: string; sku: string; label: string; casePack: number; price: number; wholesale: number; onSale: boolean; msrp: number | null; casePrice: number | null }[];
}

/** What a salon can buy, at its prices (never our cost). */
export async function shopCatalog(db: SupabaseClient, acct: Account, today: string): Promise<ShopProduct[]> {
  const { data } = await db.from("hv_products").select("id,name,description,category,hazmat,sds_path,professional,retail,hv_brands!inner(name,house,active),hv_product_photos(path,sort),hv_variants(id,sku,size_label,color_label,case_pack,wholesale_cents,case_cents,sale_cents,sale_starts,sale_ends,msrp_cents,active,sort)").eq("active", true).eq("hv_brands.active", true).or("professional.eq.true,retail.eq.true").order("name").limit(1000);
  const pub = (p: string) => db.storage.from("hairvana").getPublicUrl(p).data.publicUrl;
  type P = { id: string; name: string; description: string; category: string; hazmat: string; sds_path: string | null; professional: boolean; retail: boolean; hv_brands: { name: string; house: boolean }; hv_product_photos: { path: string; sort: number }[]; hv_variants: Row[] };
  return ((data ?? []) as unknown as P[]).map((p) => {
    const photo = [...p.hv_product_photos].sort((a, b) => a.sort - b.sort)[0];
    return {
      id: p.id, name: p.name, brand: p.hv_brands.name, house: p.hv_brands.house, category: p.category, description: p.description, hazmat: p.hazmat,
      photo: photo ? pub(photo.path) : null, sds: p.sds_path ? pub(p.sds_path) : null, professional: p.professional, retail: p.retail,
      sizes: p.hv_variants.filter((v) => v.active).sort((a, b) => a.sort - b.sort).map((v) => {
        const price = salonPrice(v, { tierBp: acct.tierBp, override: acct.overrides.get(v.id) ?? null, today });
        return { id: v.id, sku: v.sku, label: [v.size_label, v.color_label].filter(Boolean).join(" · ") || "One size", casePack: v.case_pack, price, wholesale: v.wholesale_cents, onSale: price < v.wholesale_cents && !acct.overrides.has(v.id) && v.sale_cents === price, msrp: v.msrp_cents, casePrice: v.case_cents && v.case_pack > 1 ? salonPrice(v, { tierBp: acct.tierBp, override: acct.overrides.get(v.id) ?? null, today, byCase: true }) : null };
      }),
    };
  }).filter((p) => p.sizes.length);
}

/** What the salon owes on account: invoiced orders not yet paid. */
export async function openBalance(db: SupabaseClient, businessId: string): Promise<number> {
  const { data } = await db.from("hv_orders").select("total_cents,paid_cents").eq("business_id", businessId).eq("payment_method", "terms").eq("payment_status", "invoiced").neq("status", "cancelled");
  return (data ?? []).reduce((a, o) => a + (o.total_cents as number) - ((o.paid_cents as number) ?? 0), 0);
}

export async function orderEvent(db: SupabaseClient, orderId: string, kind: string, note = "", by = "") {
  await db.from("hv_order_events").insert({ order_id: orderId, kind, note: note.slice(0, 500), by_name: by.slice(0, 80) });
}

/** Credit on a salon's supply account (from returns), never below zero. */
export async function creditBalance(db: SupabaseClient, businessId: string): Promise<number> {
  const { data } = await db.from("hv_credits").select("change_cents").eq("business_id", businessId);
  return Math.max(0, (data ?? []).reduce((a, r) => a + (r.change_cents as number), 0));
}
