import { applyStoreStripeEvent, stripeStoreConfigured, type StoreStripeEvent } from "@/lib/store/stripe";
import { verifyStripeSignature } from "@/lib/store/stripe-signature";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  if (!stripeStoreConfigured()) return Response.json({ ok: false }, { status: 404 });
  const raw = await request.text();
  if (!(await verifyStripeSignature(raw, request.headers.get("stripe-signature"), process.env.STRIPE_STORE_WEBHOOK_SECRET!))) {
    return Response.json({ ok: false }, { status: 401 });
  }
  try {
    await applyStoreStripeEvent(createAdminClient(), JSON.parse(raw) as StoreStripeEvent);
    return Response.json({ ok: true });
  } catch {
    return Response.json({ ok: false }, { status: 500 });
  }
}
