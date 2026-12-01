import { NextResponse, type NextRequest } from "next/server";
import { getContext } from "@/lib/context";
import { shopifyAvailable } from "@/lib/platform/features";
import { installUrl, validShop } from "@/lib/shopify/auth";
import { newKey } from "@/lib/screens/pairing";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const site = () => (process.env.SITE_URL ?? "https://chairvana.app").replace(/\/$/, "");

/** Start connecting a Shopify store: an owner types their store, Shopify asks them to approve. */
export async function GET(request: NextRequest) {
  if (!shopifyAvailable()) return NextResponse.json({ error: "Shopify isn't available yet." }, { status: 404 });
  const ctx = await getContext();
  if (!ctx.can("settings.payments")) return NextResponse.redirect(`${site()}/app/settings/store?shopify=denied`);
  const shop = validShop(request.nextUrl.searchParams.get("shop"));
  if (!shop) return NextResponse.redirect(`${site()}/app/settings/store?shopify=bad_shop`);
  const state = newKey();
  const db = createAdminClient();
  await db.from("shopify_install_states").delete().lt("expires_at", new Date().toISOString());
  const { error } = await db.from("shopify_install_states").insert({ state, business_id: ctx.business.id, staff_id: ctx.staff.id, shop_domain: shop });
  if (error) return NextResponse.redirect(`${site()}/app/settings/store?shopify=error`);
  return NextResponse.redirect(installUrl(shop, process.env.SHOPIFY_API_KEY!, `${site()}/api/shopify/callback`, state));
}
