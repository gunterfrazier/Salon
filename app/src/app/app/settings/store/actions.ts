"use server";

import { revalidatePath } from "next/cache";
import { recordAudit } from "@/lib/audit/audit";
import { denied, featureOff, getContext } from "@/lib/context";
import { cleanShippingAddress, PRODUCT_DELIVERY, validCheckoutSettings } from "@/lib/store/checkout";
import { getStorePaymentAccount, startStoreOnboarding, storeAccountReady, stripeStoreAvailableFor } from "@/lib/store/stripe";
import { validOrderId } from "@/lib/store/server";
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
  if (!b) return { ok: false, error: "Couldn’t load the shop settings." };
  const { data: saved, error } = await db.from("businesses").update({ store_settings: { ...b.store_settings, links } })
    .eq("id", ctx.business.id).eq("store_settings", JSON.stringify(b.store_settings)).select("id").maybeSingle();
  if (error || !saved) return { ok: false, error: "Shop settings changed. Reload and try again." };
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

export async function saveCheckoutSettings(raw: unknown): Promise<Result> {
  const ctx = await getContext();
  const block = featureOff(ctx, "storefront") ?? denied(ctx, "settings.payments");
  if (block) return block;
  if (!validCheckoutSettings(raw)) return { ok: false, error: "Use 1–30 days for holds and enter valid shipping prices." };
  const db = createAdminClient();
  if (raw.shippingEnabled || raw.pickupPayment !== "at_pickup") {
    const account = await getStorePaymentAccount(db, ctx.business.id);
    if (!account || !await storeAccountReady(account).catch(() => false)) {
      return { ok: false, error: "Finish connecting Stripe before taking online payments." };
    }
  }
  const { data: business } = await db.from("businesses").select("slug,store_settings,street,city,state,zip")
    .eq("id", ctx.business.id).single();
  if (!business) return { ok: false, error: "Couldn’t load the shop settings." };
  if (raw.pickupPayment !== "at_pickup" && !cleanShippingAddress({
    line1: business.street, city: business.city, state: business.state, postal_code: business.zip,
  })) return { ok: false, error: "Add a complete U.S. salon address before accepting prepaid pickups." };
  const { data, error } = await db.from("businesses").update({ store_settings: { ...business.store_settings, checkout: raw } })
    .eq("id", ctx.business.id).eq("store_settings", JSON.stringify(business.store_settings)).select("id").maybeSingle();
  if (error || !data) return { ok: false, error: "Shop settings changed. Reload and try again." };
  await recordAudit(db, { businessId: ctx.business.id, actorStaffId: ctx.staff.id,
    actorUserId: ctx.user.id, action: "store.checkout_settings", subjectType: "business", subjectId: ctx.business.id,
    after: raw });
  revalidatePath("/app/settings/store");
  if (business.slug) revalidatePath(`/s/${business.slug}/shop`);
  return { ok: true, message: "Checkout settings saved." };
}

export async function saveProductDelivery(id: string, delivery: string): Promise<Result> {
  const ctx = await getContext();
  const block = featureOff(ctx, "storefront") ?? denied(ctx, "settings.payments");
  if (block) return block;
  if (!validOrderId(id) || !PRODUCT_DELIVERY.some(([key]) => key === delivery)) return { ok: false, error: "Choose a delivery option." };
  const db = createAdminClient();
  const { data, error } = await db.from("products").update({ storefront_delivery: delivery })
    .eq("id", id).eq("business_id", ctx.business.id).eq("storefront_listed", true).eq("archived", false).select("id").maybeSingle();
  if (error || !data) return { ok: false, error: "That product isn't listed in this shop." };
  const { data: business } = await db.from("businesses").select("slug").eq("id", ctx.business.id).maybeSingle();
  revalidatePath("/app/settings/store");
  if (business?.slug) revalidatePath(`/s/${business.slug}/shop`);
  return { ok: true, message: "Product delivery saved." };
}

export async function connectStorePayments(): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const ctx = await getContext();
  const block = featureOff(ctx, "storefront");
  if (block) return block;
  if (ctx.staff.role !== "owner" || !ctx.can("settings.payments")) return { ok: false, error: "Only an owner can connect Stripe." };
  if (!stripeStoreAvailableFor(ctx.business.id)) return { ok: false, error: "Stripe store payments aren't configured yet." };
  try {
    const url = await startStoreOnboarding(createAdminClient(), ctx.business.id);
    return { ok: true, url };
  } catch {
    return { ok: false, error: "Couldn't open Stripe setup. Try again in a moment." };
  }
}
