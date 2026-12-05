import { applySupplyEvent, supplyPaymentsReady } from "@/lib/hairvana/stripe";
import { verifyStripeSignature } from "@/lib/store/stripe-signature";
import { createAdminClient } from "@/lib/supabase/admin";

/** Stripe events for Hairvana supply orders (Hairvana's own account). */
export async function POST(request: Request) {
  const secret = process.env.STRIPE_SUPPLY_WEBHOOK_SECRET;
  if (!supplyPaymentsReady() || !secret) return Response.json({ ok: false }, { status: 404 });
  const raw = await request.text();
  if (!(await verifyStripeSignature(raw, request.headers.get("stripe-signature"), secret))) return Response.json({ ok: false }, { status: 401 });
  try {
    await applySupplyEvent(createAdminClient(), JSON.parse(raw));
    return Response.json({ ok: true });
  } catch {
    return Response.json({ ok: false }, { status: 500 });
  }
}
