import { NextResponse, type NextRequest } from "next/server";
import { recordAudit } from "@/lib/audit/audit";
import { shopifyAvailable } from "@/lib/platform/features";
import { sealToken, validShop, verifyQueryHmac } from "@/lib/shopify/auth";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const site = () => (process.env.SITE_URL ?? "https://chairvana.app").replace(/\/$/, "");
const back = (code: string) => NextResponse.redirect(`${site()}/app/settings/store?shopify=${code}`);

/**
 * Shopify sends the owner back here after they approve. The request must carry
 * Shopify's signature and the one-time state we issued for this store; then the
 * code is traded for an access token, which is stored encrypted.
 */
export async function GET(request: NextRequest) {
  if (!shopifyAvailable()) return NextResponse.json({ error: "Shopify isn't available yet." }, { status: 404 });
  const params = Object.fromEntries(request.nextUrl.searchParams.entries());
  if (!(await verifyQueryHmac(params, process.env.SHOPIFY_API_SECRET!))) return back("bad_signature");
  const shop = validShop(params.shop);
  if (!shop || !params.code || !params.state) return back("error");
  const db = createAdminClient();
  const { data: st } = await db.from("shopify_install_states").select("business_id,staff_id,shop_domain,expires_at").eq("state", params.state).maybeSingle();
  await db.from("shopify_install_states").delete().eq("state", params.state);
  if (!st || st.shop_domain !== shop || Date.parse(st.expires_at as string) < Date.now()) return back("expired");

  const res = await fetch(`https://${shop}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ client_id: process.env.SHOPIFY_API_KEY, client_secret: process.env.SHOPIFY_API_SECRET, code: params.code }),
  }).catch(() => null);
  const body = res?.ok ? ((await res.json().catch(() => null)) as { access_token?: string; scope?: string } | null) : null;
  if (!body?.access_token) return back("error");

  const { error } = await db.from("shopify_connections").upsert({
    business_id: st.business_id, shop_domain: shop, token_ciphertext: await sealToken(body.access_token, process.env.SHOPIFY_TOKEN_KEY!),
    scopes: body.scope ?? "", connected_by: st.staff_id, connected_at: new Date().toISOString(), status: "active", status_detail: null,
  }, { onConflict: "business_id" });
  if (error) return back(error.code === "23505" ? "taken" : "error");
  await recordAudit(db, { businessId: st.business_id as string, actorStaffId: st.staff_id as string | null, action: "store.shopify_connected", subjectType: "shopify", subjectId: shop, after: { shop, scopes: body.scope ?? "" } });
  return back("connected");
}
