import { StaffShell } from "@/components/StaffShell";
import { requirePermission } from "@/lib/context";
import { shopifyAvailable, supplierProgramAvailable } from "@/lib/platform/features";
import { productDelivery, readCheckoutSettings } from "@/lib/store/checkout";
import { storeAccountReady, stripeStoreAvailableFor, stripeStoreLive } from "@/lib/store/stripe";
import StoreCheckoutSettings from "./StoreCheckoutSettings";
import { cleanMerchandising } from "@/lib/store/merchandising";
import { cleanLinks } from "@/lib/store/links";
import { createAdminClient } from "@/lib/supabase/admin";
import { addDays, todayIn, zonedToUtc } from "@/lib/time/zone";
import StoreSettingsView from "./StoreSettingsView";

export const metadata = { title: "Online store" };
export const dynamic = "force-dynamic";

const NOTICE: Record<string, string> = {
  connected: "Shopify is connected.", bad_shop: "That isn't a Shopify store address (it ends in .myshopify.com).", bad_signature: "Shopify's reply couldn't be verified. Try again.",
  expired: "That connection attempt expired. Try again.", taken: "That Shopify store is already connected to another salon.", denied: "Only the owner connects Shopify.", error: "Shopify didn't connect. Try again.",
};

/** How this salon sells online: its own shop, a link to an outside merch site, Shopify, the supplier program. */
export default async function StoreSettingsPage({ searchParams }: { searchParams: Promise<{ shopify?: string; stripe?: string }> }) {
  const ctx = await requirePermission("settings.payments");
  const sp = await searchParams;
  const db = createAdminClient();
  const tz = ctx.business.timezone;
  const since = zonedToUtc(addDays(todayIn(tz), -30), 0, tz).toISOString();
  const [{ data: b }, { data: shop }, { data: clicks }, { data: catalog }] = await Promise.all([
    db.from("businesses").select("slug,store_settings,stripe_store_account_id").eq("id", ctx.business.id).single(),
    db.from("shopify_connections").select("shop_domain,status,status_detail,connected_at,last_sync_at").eq("business_id", ctx.business.id).maybeSingle(),
    db.from("link_clicks").select("link_key").eq("business_id", ctx.business.id).gte("clicked_at", since).limit(10000),
    db.from("products").select("id,name,catalog_group,variant_label,storefront_delivery").eq("business_id", ctx.business.id).eq("storefront_listed", true).eq("archived", false).not("price_cents", "is", null).or("catalog_type.is.null,catalog_type.neq.professional").order("name").limit(300),
  ]);
  const settings = (b?.store_settings ?? {}) as Record<string, unknown>;
  const counts: Record<string, number> = {};
  for (const c of clicks ?? []) counts[c.link_key as string] = (counts[c.link_key as string] ?? 0) + 1;
  const program = supplierProgramAvailable(settings);
  const { data: items } = program
    ? await db.from("program_items").select("id,name,brand,min_price_cents,advertised_price_cents,consumer_ok,supplier_programs!inner(name,active)").eq("active", true).eq("supplier_programs.active", true).limit(200)
    : { data: null };
  const stripeConfigured = stripeStoreAvailableFor(ctx.business.id);
  const account = b?.stripe_store_account_id;
  const connected = !!account;
  const stripeReady = stripeConfigured && !!account && await storeAccountReady(account).catch(() => false);
  const products = (catalog ?? []).map((p) => ({
    id: p.id as string, name: [p.name, p.variant_label].filter(Boolean).join(" · "),
    group: p.catalog_group as string | null, delivery: productDelivery(p.storefront_delivery),
  }));
  return (
    <StaffShell current="/app/settings/store">
      <StoreSettingsView
        slug={(b?.slug as string | null) ?? null}
        catalog={products}
        checkout={<StoreCheckoutSettings
          initial={readCheckoutSettings(settings.checkout)} products={products}
          stripe={{ configured: stripeConfigured, connected, ready: stripeReady, live: stripeStoreLive(), owner: ctx.staff.role === "owner" }}
          stripeReturn={sp.stripe === "returned" || sp.stripe === "refresh"}
        />}
        merchandising={cleanMerchandising(settings.merchandising)}
        links={cleanLinks(settings.links).map((l) => ({ ...l, clicks: counts[l.key] ?? 0 }))}
        shopify={{ available: shopifyAvailable(), isOwner: ctx.staff.role === "owner", connection: shop ? { domain: shop.shop_domain as string, status: shop.status as string, detail: shop.status_detail as string | null } : null }}
        program={program ? (items ?? []).map((i) => ({ id: i.id as string, name: [i.brand, i.name].filter(Boolean).join(" "), min: i.min_price_cents as number, advertised: i.advertised_price_cents as number | null, consumer: !!i.consumer_ok })) : null}
        notice={sp.shopify ? NOTICE[sp.shopify] ?? null : null}
      />
    </StaffShell>
  );
}
