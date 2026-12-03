import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { cleanShippingAddress, pickupPaymentChoices, readCheckoutSettings, shippingCents, validCheckoutSettings } from "./checkout";
import { verifyStripeSignature } from "./stripe-signature";

describe("store checkout settings", () => {
  it("keeps existing stores on their three-day pickup policy", () => {
    const settings = readCheckoutSettings(null);
    expect(settings.holdDays).toBe(3);
    expect(settings.shippingEnabled).toBe(false);
    expect(pickupPaymentChoices(settings, true)).toEqual(["at_pickup"]);
    expect(pickupPaymentChoices({ ...settings, pickupPayment: "online" }, false)).toEqual([]);
    expect(pickupPaymentChoices({ ...settings, pickupPayment: "choice" }, true)).toEqual(["at_pickup", "online"]);
  });

  it("uses the base rate once and the additional rate per extra item", () => {
    const settings = { ...readCheckoutSettings(null), shippingBaseCents: 650, shippingExtraCents: 200 };
    expect(shippingCents(settings, 0)).toBe(0);
    expect(shippingCents(settings, 1)).toBe(650);
    expect(shippingCents(settings, 3)).toBe(1050);
    expect(validCheckoutSettings({ ...settings, shippingExtraCents: -1 })).toBe(false);
    expect(validCheckoutSettings({ ...settings, holdDays: 31 })).toBe(false);
  });

  it("normalizes shipping addresses and rejects incomplete ones", () => {
    const address = { line1: " 123 Example St ", city: "Birmingham", state: "al", postal_code: "35203-1234" };
    expect(cleanShippingAddress(address)).toEqual({ ...address, line1: "123 Example St", line2: "", state: "AL", country: "US" });
    expect(cleanShippingAddress({ ...address, state: "ON" })).toBeNull();
    expect(cleanShippingAddress({ ...address, postal_code: "3520" })).toBeNull();
  });
});

it("verifies Stripe signatures against the exact body and timestamp", async () => {
  const at = 1_800_000_000;
  const secret = "webhook-test";
  const body = '{"id":"evt_1"}';
  const sig = createHmac("sha256", secret).update(`${at}.${body}`).digest("hex");
  const header = `t=${at},v1=${"0".repeat(64)},v1=${sig}`;
  await expect(verifyStripeSignature(body, header, secret, at * 1000)).resolves.toBe(true);
  await expect(verifyStripeSignature(body + "\n", header, secret, at * 1000)).resolves.toBe(false);
  await expect(verifyStripeSignature(body, header, secret, (at + 301) * 1000)).resolves.toBe(false);
});
