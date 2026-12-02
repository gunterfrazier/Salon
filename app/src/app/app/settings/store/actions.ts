"use server";

import { revalidatePath } from "next/cache";
import { recordAudit } from "@/lib/audit/audit";
import { denied, featureOff, getContext } from "@/lib/context";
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
