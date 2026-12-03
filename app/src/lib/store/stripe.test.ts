import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, expect, it, vi } from "vitest";
import { openOrderPayment, syncOrderPayment, type PaymentOrder } from "./stripe";

vi.mock("server-only", () => ({}));
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it("creates checkout on the salon account using the stored address and quoted price", async () => {
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_mock_only");
  vi.stubEnv("STRIPE_STORE_WEBHOOK_SECRET", "whsec_mock_only");
  const http = vi.fn()
    .mockResolvedValueOnce(Response.json({ id: "cus_test" }))
    .mockResolvedValueOnce(Response.json({ id: "cs_test", url: "https://checkout.stripe.com/test" }));
  vi.stubGlobal("fetch", http);
  const fields: Record<string, unknown> = {};
  const q = { update: (value: object) => { Object.assign(fields, value); return q; },
    eq: () => q, gt: () => q, or: () => q, select: () => q, maybeSingle: async () => ({ data: { id: "order" } }) };
  const rpc = vi.fn().mockResolvedValue({ error: null });
  const db = { from: () => q, rpc } as unknown as SupabaseClient;
  const order: PaymentOrder = {
    id: "order", code: "ABCDEF", customer_name: "Test Buyer", email: "buyer@example.test",
    stripe_account: "acct_test", payment_status: "awaiting", status: "reserved", checkout_session_id: null,
    expires_at: new Date(Date.now() + 39 * 60_000).toISOString(), shipping_cents: 700, fulfillment: "shipping",
    shipping_address: { line1: "100 Example Street", line2: "", city: "Birmingham", state: "AL", postal_code: "35203", country: "US" },
    shop_order_lines: [{ name: "Shampoo", qty: 2, price_cents: 1000 }],
  };
  await expect(openOrderPayment(db, order, "sample", null)).resolves.toEqual("https://checkout.stripe.com/test");
  const customer = http.mock.calls[0][1];
  expect(customer.body.get("shipping[address][postal_code]")).toBe("35203");
  expect(customer.headers.get("stripe-account")).toBe("acct_test");
  const session = http.mock.calls[1][1];
  expect(session.headers.get("idempotency-key")).toBe("store-checkout-order");
  expect(session.body.get("line_items[0][price_data][unit_amount]")).toBe("1000");
  expect(session.body.get("line_items[1][price_data][unit_amount]")).toBe("700");
  expect(session.body.get("automatic_tax[enabled]")).toBe("true");
  expect(fields.checkout_session_id).toBe("cs_test");

  await syncOrderPayment(db, { ...order, checkout_session_id: "cs_test" }, {
    id: "cs_test", url: null, status: "complete", payment_status: "paid", amount_total: 2835,
    currency: "usd", payment_intent: "pi_test", metadata: { chairvana_store_order: order.id },
    total_details: { amount_tax: 135, amount_shipping: 0 },
  });
  expect(rpc).toHaveBeenCalledWith("record_store_payment", {
    p_order: order.id, p_account: "acct_test", p_session: "cs_test", p_intent: "pi_test", p_total: 2835, p_tax: 135,
  });
});
