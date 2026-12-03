"use server";

import { revalidatePath } from "next/cache";
import { recordAudit } from "@/lib/audit/audit";
import { denied, featureOff, getContext } from "@/lib/context";
import { cleanMerchandising } from "@/lib/store/merchandising";
import { cleanLinks, type ExternalLink } from "@/lib/store/links";
import { createAdminClient } from "@/lib/supabase/admin";

type Result = { ok: true; message?: string } | { ok: false; error: string };

/** Links to the salon's own merch sites, shown in its shop and on its page. */
export async function saveLinks(raw: ExternalLink[]): Promise<Result> {
  const ctx = await getContext();
  const featureBlock = featureOff(ctx, "storefront");
  if (featureBlock) return featureBlock;
  const no = denied(ctx, "settings.payments");
  if (no) return no;
  const links = cleanLinks(raw.map((l, i) => ({ ...l, key: l.key || `link-${i + 1}` })));
  if (raw.some((l) => l.label.trim() || l.url.trim()) && links.length < raw.filter((l) => l.label.trim() || l.url.trim()).length) {
    return { ok: false, error: "Each link needs a name and a full https:// address." };
  }
  const db = createAdminClient();
  const { data: b } = await db.from("businesses").select("slug,store_settings").eq("id", ctx.business.id).single();
  const { error } = await db.from("businesses").update({ store_settings: { ...((b?.store_settings ?? {}) as object), links } }).eq("id", ctx.business.id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/app/settings/store");
  if (b?.slug) revalidatePath(`/s/${b.slug}`, "layout");
  return { ok: true, message: "Saved." };
}

/** Stop using the Shopify connection here. The app is removed from the store in Shopify's admin. */
export async function disconnectShopify(): Promise<Result> {
  const ctx = await getContext();
  const featureBlock = featureOff(ctx, "storefront");
  if (featureBlock) return featureBlock;
  if (ctx.staff.role !== "owner") return { ok: false, error: "Only the owner disconnects Shopify." };
  const db = createAdminClient();
  const { data } = await db.from("shopify_connections").delete().eq("business_id", ctx.business.id).select("shop_domain");
  if (data?.length) await recordAudit(db, { businessId: ctx.business.id, actorStaffId: ctx.staff.id, actorUserId: ctx.user.id, action: "store.shopify_disconnected", subjectType: "shopify", subjectId: data[0].shop_domain as string });
  revalidatePath("/app/settings/store");
  return { ok: true, message: "Disconnected. Also remove the Chairvana app in your Shopify admin." };
}

/** Update public shop copy without replacing an inventory or commerce connection. */
export async function saveMerchandising(raw: unknown): Promise<Result> {
  const ctx = await getContext();
  const block = featureOff(ctx, "storefront") ?? denied(ctx, "settings.payments");
  if (block) return block;
  const db = createAdminClient();
  const { data: business, error } = await db.from("businesses")
    .select("slug,store_settings").eq("id", ctx.business.id).single();
  if (error || !business) return { ok: false, error: "Couldn’t load the shop settings." };
  const content = cleanMerchandising(raw);
  if (raw && typeof raw === "object" && "retailOffer" in raw && raw.retailOffer && !content.retailOffer) {
    return { ok: false, error: "Choose a category, a discount from 1% to 90%, and a valid start and end date." };
  }
  const settings = business.store_settings as Record<string, unknown> | null;
  let query = db.from("businesses").update({ store_settings: { ...settings, merchandising: content } }).eq("id", ctx.business.id);
  query = settings === null ? query.is("store_settings", null) : query.eq("store_settings", JSON.stringify(settings));
  const { data: updated, error: writeError } = await query.select("id").maybeSingle();
  if (writeError || !updated) return { ok: false, error: "Shop settings changed. Reload and try again." };
  revalidatePath("/app/settings/store");
  if (business.slug) revalidatePath(`/s/${business.slug}/shop`);
  return { ok: true, message: "Shop display saved." };
}
