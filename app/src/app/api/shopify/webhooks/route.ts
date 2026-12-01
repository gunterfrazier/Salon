import { NextResponse, type NextRequest } from "next/server";
import { shopifyAvailable } from "@/lib/platform/features";
import { validShop, verifyWebhookHmac } from "@/lib/shopify/auth";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/**
 * Shopify webhooks. Only requests signed with the app secret count. Each event
 * is recorded once (Shopify retries, so repeats are acknowledged and ignored).
 * Uninstalling the app marks the connection; other events are kept for sync.
 */
export async function POST(request: NextRequest) {
  if (!shopifyAvailable()) return NextResponse.json({ ok: false }, { status: 404 });
  const raw = new Uint8Array(await request.arrayBuffer());
  if (!(await verifyWebhookHmac(raw, request.headers.get("x-shopify-hmac-sha256"), process.env.SHOPIFY_API_SECRET!))) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const id = request.headers.get("x-shopify-webhook-id") ?? request.headers.get("x-shopify-event-id");
  const topic = request.headers.get("x-shopify-topic") ?? "unknown";
  const shop = validShop(request.headers.get("x-shopify-shop-domain"));
  if (!id) return NextResponse.json({ ok: false }, { status: 400 });
  const db = createAdminClient();
  const { error } = await db.from("webhook_events").insert({ provider: "shopify", event_id: id, topic, shop_domain: shop });
  if (error) {
    // Already recorded: Shopify is retrying.
    if (error.code === "23505") return NextResponse.json({ ok: true, duplicate: true });
    return NextResponse.json({ ok: false }, { status: 500 });
  }
  if (topic === "app/uninstalled" && shop) {
    await db.from("shopify_connections").update({ status: "uninstalled", status_detail: "The app was removed in Shopify." }).eq("shop_domain", shop);
  }
  await db.from("webhook_events").update({ processed_at: new Date().toISOString() }).eq("provider", "shopify").eq("event_id", id);
  return NextResponse.json({ ok: true });
}
