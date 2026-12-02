"use server";

import { revalidatePath } from "next/cache";
import { denied, getContext } from "@/lib/context";
import { catalogType } from "@/lib/inventory/stock";
import { cleanMarkup, emptyMarkup, suggestPrice } from "@/lib/inventory/markup";
import { recordAudit } from "@/lib/audit/audit";
import { createAdminClient } from "@/lib/supabase/admin";

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const refreshed = () => {
  revalidatePath("/app/inventory");
  revalidatePath("/app/sell");
};

export async function saveMarkup(raw: unknown) {
  const ctx = await getContext();
  const no = denied(ctx, "inventory.manage");
  if (no) return no;
  const rules = cleanMarkup(raw);
  if (!rules) return { ok: false as const, error: "Check percentages, match values, and priorities." };
  const { error } = await ctx.supabase.from("businesses").update({ catalog_pricing: rules }).eq("id", ctx.business.id);
  if (error) return { ok: false as const, error: "Couldn't save pricing rules." };
  refreshed();
  return { ok: true as const };
}

export async function publishPrices(picks: { id: string; current: number | null; price: number }[]) {
  const ctx = await getContext();
  const no = denied(ctx, "inventory.manage");
  if (no) return no;
  if (!Array.isArray(picks) || !picks.length || picks.length > 100 || picks.some((item) => !item || !uuid.test(item.id))) {
    return { ok: false as const, error: "Select up to 100 products." };
  }
  const location = ctx.business.id;
  const [{ data: business }, { data: products }] = await Promise.all([
    ctx.supabase.from("businesses").select("catalog_pricing").eq("id", location).single(),
    ctx.supabase.from("products").select("id,cost_cents,price_cents,price_override_cents,vendor,brand,line,catalog_tags")
      .eq("business_id", location).eq("archived", false).in("id", picks.map((item) => item.id)),
  ]);
  if (!business || products?.length !== picks.length) return { ok: false as const, error: "A product changed. Refresh the preview." };
  const config = cleanMarkup(business.catalog_pricing) ?? emptyMarkup;
  const expected = new Map(picks.map((item) => [item.id, item]));
  const changes = [];
  for (const product of products) {
    const { id, cost_cents: cost, price_cents: current, price_override_cents: override, vendor, brand, line, catalog_tags: tags } = product;
    const suggestion = suggestPrice({ costCents: cost, override, vendor, brand, line, tags }, config);
    if (suggestion.price === null || suggestion.price !== expected.get(id)?.price || current !== expected.get(id)?.current) {
      return { ok: false as const, error: "Pricing changed. Refresh the preview before publishing." };
    }
    changes.push({ id, previous_price: current, next_price: suggestion.price, cost, override_price: override, vendor, brand, line, tags });
  }
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("apply_catalog_prices", { location, expected_rules: business.catalog_pricing, picks: changes });
  if (error) return { ok: false as const, error: error.code === "40001" ? error.message : "Couldn't publish prices." };
  await recordAudit(admin, {
    businessId: location, actorStaffId: ctx.staff.id, actorUserId: ctx.user.id, action: "catalog.prices_published",
    subjectType: "catalog_price_batch", subjectId: String(data),
    after: { products: changes.length, changes: changes.map((c) => ({ id: c.id, from: c.previous_price, to: c.next_price })) },
  });
  refreshed();
  return { ok: true as const, batch: String(data) };
}

export async function undoPrices(batch: string) {
  const ctx = await getContext();
  const no = denied(ctx, "inventory.manage");
  if (no) return no;
  if (!uuid.test(batch)) return { ok: false as const, error: "Pick a published batch." };
  const admin = createAdminClient();
  const { error } = await admin.rpc("undo_catalog_prices", { location: ctx.business.id, batch });
  if (error) return { ok: false as const, error: error.code === "40001" ? error.message : "Couldn't undo prices." };
  await recordAudit(admin, { businessId: ctx.business.id, actorStaffId: ctx.staff.id, actorUserId: ctx.user.id, action: "catalog.prices_undone", subjectType: "catalog_price_batch", subjectId: batch });
  refreshed();
  return { ok: true as const };
}

export async function setStorefrontListing(id: string, listed: boolean) {
  const ctx = await getContext();
  const no = denied(ctx, "inventory.manage");
  if (no) return no;
  if (!uuid.test(id) || typeof listed !== "boolean") return { ok: false as const, error: "Select a product." };
  const location = ctx.business.id;
  const { data: product } = await ctx.supabase.from("products").select("kind,catalog_type,price_cents")
    .eq("business_id", location).eq("id", id).eq("archived", false).maybeSingle();
  if (!product || (listed && (catalogType({ kind: product.kind, catalogType: product.catalog_type }) === "professional" || !(product.price_cents > 0)))) {
    return { ok: false as const, error: "Only priced retail or merchandise can be listed." };
  }
  let update = ctx.supabase.from("products").update({ storefront_listed: listed })
    .eq("business_id", location).eq("id", id).eq("archived", false);
  if (listed) {
    update = update.eq("kind", product.kind).eq("price_cents", product.price_cents);
    update = product.catalog_type === null ? update.is("catalog_type", null) : update.eq("catalog_type", product.catalog_type);
  }
  const { data, error } = await update.select("id").maybeSingle();
  if (error || !data) return { ok: false as const, error: "Couldn't update the listing." };
  refreshed();
  return { ok: true as const };
}
