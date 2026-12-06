"use server";

import { revalidatePath } from "next/cache";
import { denied, getContext } from "@/lib/context";
import { cleanListingPrice } from "@/lib/hairvana/store";
import { createAdminClient } from "@/lib/supabase/admin";

/** Lists a Hairvana product in this salon's online store (or changes its price, or takes it down). */
export async function saveListing(variantId: string, price: string, active: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
  const ctx = await getContext();
  const no = denied(ctx, "settings.payments");
  if (no) return no;
  if (!/^[0-9a-f-]{36}$/i.test(variantId)) return { ok: false, error: "Product not found." };
  const db = createAdminClient();
  const { data: v } = await db.from("hv_variants").select("id,map_cents,active,hv_products!inner(store_dropship,active)").eq("id", variantId).maybeSingle();
  const p = v?.hv_products as unknown as { store_dropship: boolean; active: boolean } | null;
  if (!v || !v.active || !p?.store_dropship || !p.active) return { ok: false, error: "This product isn't offered for online stores." };
  const c = cleanListingPrice(price, v.map_cents as number | null);
  if (!c.ok) return c;
  const { error } = await db.from("hv_store_listings").upsert({ business_id: ctx.business.id, variant_id: variantId, price_cents: c.cents, active, updated_at: new Date().toISOString() }, { onConflict: "business_id,variant_id" });
  if (error) return { ok: false, error: "Couldn't save. Try again." };
  revalidatePath("/app/settings/store/hairvana");
  return { ok: true };
}
