"use server";

import { revalidatePath } from "next/cache";
import { audit, hqActor } from "@/lib/hq/auth";
import { CATEGORIES, cleanProduct, cleanVariant, money, parseImport, type ProductInput, type VariantInput } from "@/lib/hairvana/catalog";
import { createAdminClient } from "@/lib/supabase/admin";

type Result = { ok: true; id?: string; note?: string } | { ok: false; error: string };
const NOPE = { ok: false as const, error: "Your role doesn't include the catalog." };
const UUID = /^[0-9a-f-]{36}$/i;
const refresh = (id?: string) => { revalidatePath("/hq/catalog"); if (id) revalidatePath(`/hq/catalog/${id}`); };

/** Saves a product and its sizes together. Sizes left out are removed. */
export async function saveProduct(id: string | null, product: Partial<ProductInput>, variants: Partial<VariantInput>[]): Promise<Result> {
  const me = await hqActor(["catalog"]);
  if (!me) return NOPE;
  const p = cleanProduct(product);
  if (!p.ok) return p;
  if (!variants.length) return { ok: false, error: "Add at least one size." };
  const clean = [];
  for (const [i, v] of variants.entries()) {
    const c = cleanVariant(v, i + 1);
    if (!c.ok) return c;
    clean.push({ id: v.id && UUID.test(v.id) ? v.id : null, ...c.value, sort: i });
  }
  const skus = clean.map((v) => v.sku);
  if (new Set(skus).size !== skus.length) return { ok: false, error: "Two sizes have the same SKU." };
  const db = createAdminClient();
  const { data: taken } = await db.from("hv_variants").select("sku,product_id").in("sku", skus);
  const clash = (taken ?? []).find((t) => t.product_id !== id);
  if (clash) return { ok: false, error: `SKU ${clash.sku} is already used by another product.` };
  const upcs = clean.map((v) => v.upc).filter(Boolean) as string[];
  if (upcs.length) {
    const { data: u } = await db.from("hv_variants").select("upc,product_id").in("upc", upcs);
    const c = (u ?? []).find((t) => t.product_id !== id);
    if (c) return { ok: false, error: `UPC ${c.upc} is already used by another product.` };
  }
  const now = new Date().toISOString();
  const { data: saved, error } = id
    ? await db.from("hv_products").update({ ...p.value, updated_at: now }).eq("id", id).select("id").single()
    : await db.from("hv_products").insert(p.value).select("id").single();
  if (error || !saved) return { ok: false, error: "Couldn't save the product. Try again." };
  const pid = saved.id as string;
  const { data: existing } = await db.from("hv_variants").select("id").eq("product_id", pid);
  const keep = new Set(clean.map((v) => v.id).filter(Boolean));
  const gone = (existing ?? []).map((e) => e.id as string).filter((x) => !keep.has(x));
  if (gone.length) await db.from("hv_variants").delete().in("id", gone);
  for (const v of clean) {
    const { id: vid, ...row } = v;
    const r = vid ? await db.from("hv_variants").update(row).eq("id", vid).eq("product_id", pid) : await db.from("hv_variants").insert({ ...row, product_id: pid });
    if (r.error) return { ok: false, error: `Couldn't save size ${v.sku}: ${/duplicate|unique/i.test(r.error.message) ? "that SKU or UPC is taken" : "try again"}.` };
  }
  await audit(me, id ? "catalog.product_update" : "catalog.product_create", { type: "hv_product", id: pid }, { name: p.value.name, sizes: clean.length });
  refresh(pid);
  return { ok: true, id: pid };
}

const PHOTO: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export async function uploadCatalogFile(form: FormData): Promise<Result> {
  const me = await hqActor(["catalog"]);
  if (!me) return NOPE;
  const productId = String(form.get("productId") ?? "");
  const kind = form.get("kind") === "sds" ? "sds" : "photo";
  const file = form.get("file");
  if (!UUID.test(productId) || !(file instanceof File)) return { ok: false, error: "Pick a file." };
  if (kind === "photo" && !PHOTO[file.type]) return { ok: false, error: "Use a JPG, PNG or WebP picture." };
  if (kind === "sds" && file.type !== "application/pdf") return { ok: false, error: "Safety data sheets must be PDF files." };
  if (file.size > 10 * 1024 * 1024) return { ok: false, error: "That file is too large (10 MB max)." };
  const db = createAdminClient();
  const path = `products/${productId}/${kind}-${crypto.randomUUID()}.${kind === "sds" ? "pdf" : PHOTO[file.type]}`;
  const { error } = await db.storage.from("hairvana").upload(path, file, { contentType: file.type, cacheControl: "31536000" });
  if (error) return { ok: false, error: `Upload failed: ${error.message}` };
  if (kind === "sds") {
    const { data: old } = await db.from("hv_products").select("sds_path").eq("id", productId).single();
    await db.from("hv_products").update({ sds_path: path }).eq("id", productId);
    if (old?.sds_path) await db.storage.from("hairvana").remove([old.sds_path as string]);
  } else {
    const { count } = await db.from("hv_product_photos").select("id", { count: "exact", head: true }).eq("product_id", productId);
    if ((count ?? 0) >= 8) { await db.storage.from("hairvana").remove([path]); return { ok: false, error: "Up to 8 photos per product." }; }
    await db.from("hv_product_photos").insert({ product_id: productId, path, sort: count ?? 0 });
  }
  await audit(me, kind === "sds" ? "catalog.sds_upload" : "catalog.photo_upload", { type: "hv_product", id: productId });
  refresh(productId);
  return { ok: true };
}

export async function removeCatalogPhoto(photoId: string): Promise<Result> {
  const me = await hqActor(["catalog"]);
  if (!me) return NOPE;
  const db = createAdminClient();
  const { data: ph } = await db.from("hv_product_photos").select("path,product_id").eq("id", photoId).maybeSingle();
  if (!ph) return { ok: true };
  await db.from("hv_product_photos").delete().eq("id", photoId);
  await db.storage.from("hairvana").remove([ph.path as string]);
  refresh(ph.product_id as string);
  return { ok: true };
}

export async function saveBrand(id: string | null, b: { name: string; house: boolean; vendorId: string; about: string; minOrder: string; licensedOnly: boolean; active: boolean }): Promise<Result> {
  const me = await hqActor(["catalog"]);
  if (!me) return NOPE;
  const name = b.name.trim().slice(0, 80);
  if (!name) return { ok: false, error: "Give the brand a name." };
  const min = money(b.minOrder);
  if (min === "invalid") return { ok: false, error: "Check the minimum order." };
  const row = { name, house: b.house, vendor_id: UUID.test(b.vendorId) ? b.vendorId : null, about: b.about.trim().slice(0, 2000), min_order_cents: min ?? 0, licensed_only: b.licensedOnly, active: b.active };
  const db = createAdminClient();
  const { data, error } = id ? await db.from("hv_brands").update(row).eq("id", id).select("id").single() : await db.from("hv_brands").insert(row).select("id").single();
  if (error) return { ok: false, error: /duplicate|unique/i.test(error.message) ? "There's already a brand with that name." : "Couldn't save. Try again." };
  await audit(me, id ? "catalog.brand_update" : "catalog.brand_create", { type: "hv_brand", id: data!.id }, { name });
  revalidatePath("/hq/catalog/brands");
  return { ok: true };
}

export async function saveVendor(id: string | null, v: { name: string; contactName: string; email: string; phone: string; terms: string; leadDays: string; dropShips: boolean; notes: string; active: boolean }): Promise<Result> {
  const me = await hqActor(["catalog"]);
  if (!me) return NOPE;
  const name = v.name.trim().slice(0, 120);
  if (!name) return { ok: false, error: "Give the vendor a name." };
  const lead = Math.round(Number(v.leadDays || 7));
  const row = { name, contact_name: v.contactName.trim().slice(0, 120), email: v.email.trim().slice(0, 200), phone: v.phone.trim().slice(0, 40), terms: v.terms.trim().slice(0, 200), lead_days: Number.isFinite(lead) ? Math.min(180, Math.max(0, lead)) : 7, drop_ships: v.dropShips, notes: v.notes.trim().slice(0, 2000), active: v.active };
  const db = createAdminClient();
  const { data, error } = id ? await db.from("hv_vendors").update(row).eq("id", id).select("id").single() : await db.from("hv_vendors").insert(row).select("id").single();
  if (error) return { ok: false, error: "Couldn't save. Try again." };
  await audit(me, id ? "catalog.vendor_update" : "catalog.vendor_create", { type: "hv_vendor", id: data!.id }, { name });
  revalidatePath("/hq/catalog/brands");
  return { ok: true };
}

export async function saveTier(id: string | null, name: string, percentOff: string): Promise<Result> {
  const me = await hqActor(["catalog", "finance"]);
  if (!me) return NOPE;
  const n = name.trim().slice(0, 40);
  const pct = Number(percentOff);
  if (!n) return { ok: false, error: "Give the tier a name." };
  if (!Number.isFinite(pct) || pct < 0 || pct > 50) return { ok: false, error: "The discount should be 0 to 50%." };
  const db = createAdminClient();
  const row = { name: n, discount_bp: Math.round(pct * 100) };
  const { error } = id ? await db.from("hv_price_tiers").update(row).eq("id", id) : await db.from("hv_price_tiers").insert(row);
  if (error) return { ok: false, error: /unique/i.test(error.message) ? "There's already a tier with that name." : "Couldn't save." };
  await audit(me, "catalog.tier_save", { type: "hv_tier", id: id ?? n }, row);
  revalidatePath("/hq/catalog/tiers");
  return { ok: true };
}

/** A salon's price tier and its own prices (by SKU). */
export async function saveSalonPricing(businessId: string, tierId: string, prices: { sku: string; price: string }[]): Promise<Result> {
  const me = await hqActor(["catalog", "finance", "orders"]);
  if (!me) return NOPE;
  if (!UUID.test(businessId)) return { ok: false, error: "That salon wasn't found." };
  const db = createAdminClient();
  await db.from("hv_accounts").upsert({ business_id: businessId, tier_id: UUID.test(tierId) ? tierId : null, updated_at: new Date().toISOString() });
  const wanted = prices.map((p) => ({ sku: p.sku.trim().toUpperCase(), price: money(p.price) })).filter((p) => p.sku);
  if (wanted.some((p) => p.price === null || p.price === "invalid")) return { ok: false, error: "Each special price needs a SKU and a price." };
  const { data: vs } = wanted.length ? await db.from("hv_variants").select("id,sku").in("sku", wanted.map((w) => w.sku)) : { data: [] };
  const bySku = new Map((vs ?? []).map((v) => [v.sku as string, v.id as string]));
  const unknown = wanted.find((w) => !bySku.has(w.sku));
  if (unknown) return { ok: false, error: `No product has SKU ${unknown.sku}.` };
  await db.from("hv_salon_prices").delete().eq("business_id", businessId);
  if (wanted.length) await db.from("hv_salon_prices").insert(wanted.map((w) => ({ business_id: businessId, variant_id: bySku.get(w.sku)!, price_cents: w.price as number })));
  await audit(me, "catalog.salon_pricing", { type: "business", id: businessId }, { tierId, special: wanted.length });
  revalidatePath(`/hq/salons/${businessId}`);
  return { ok: true };
}

/** Imports a vendor price list: new brands and products are added; existing SKUs get the new prices. */
export async function importCatalog(csv: string, defaults: { professional: boolean; retail: boolean }): Promise<Result> {
  const me = await hqActor(["catalog"]);
  if (!me) return NOPE;
  const { rows, missing } = parseImport(csv);
  if (missing.length) return { ok: false, error: `The sheet needs these columns: ${missing.join(", ")}.` };
  const good = rows.filter((r) => !r.error);
  if (!good.length) return { ok: false, error: "No lines to import." };
  const db = createAdminClient();
  const brandIds = new Map<string, string>();
  const productIds = new Map<string, string>();
  let added = 0, updated = 0;
  for (const r of good) {
    const bkey = r.brand.toLowerCase();
    if (!brandIds.has(bkey)) {
      const { data: b } = await db.from("hv_brands").select("id").ilike("name", r.brand).maybeSingle();
      const id = b?.id ?? (await db.from("hv_brands").insert({ name: r.brand.slice(0, 80) }).select("id").single()).data?.id;
      if (!id) return { ok: false, error: `Couldn't add brand ${r.brand}.` };
      brandIds.set(bkey, id as string);
    }
    const brandId = brandIds.get(bkey)!;
    const pkey = `${brandId}|${r.product.toLowerCase()}`;
    if (!productIds.has(pkey)) {
      const { data: p } = await db.from("hv_products").select("id").eq("brand_id", brandId).ilike("name", r.product).maybeSingle();
      const category = CATEGORIES.some((c) => c.key === r.category) ? r.category : "other";
      const id = p?.id ?? (await db.from("hv_products").insert({ brand_id: brandId, name: r.product.slice(0, 160), category, professional: defaults.professional, retail: defaults.retail }).select("id").single()).data?.id;
      if (!id) return { ok: false, error: `Couldn't add ${r.product}.` };
      productIds.set(pkey, id as string);
    }
    const c = cleanVariant(r.variant);
    if (!c.ok) continue;
    const { data: v } = await db.from("hv_variants").select("id").eq("sku", c.value.sku).maybeSingle();
    if (v) { await db.from("hv_variants").update(c.value).eq("id", v.id); updated++; }
    else { const ins = await db.from("hv_variants").insert({ ...c.value, product_id: productIds.get(pkey)! }); if (!ins.error) added++; }
  }
  await audit(me, "catalog.import", null, { added, updated, skipped: rows.length - good.length });
  refresh();
  return { ok: true, note: `${added} new sizes added, ${updated} updated${rows.length - good.length ? `, ${rows.length - good.length} lines skipped` : ""}.` };
}
