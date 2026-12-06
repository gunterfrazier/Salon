import { describe, expect, it } from "vitest";
import { canReport, cleanReturn, creditToUse, nextDeliveryDay, orderStops } from "./delivery";

describe("delivery and returns", () => {
  it("finds the next delivery day, honoring the cut-off", () => {
    // 2026-12-05 is a Saturday.
    expect(nextDeliveryDay([2, 4], "12:00", "2026-12-05", "09:00")).toBe("2026-12-08");
    expect(nextDeliveryDay([6], "12:00", "2026-12-05", "09:00")).toBe("2026-12-05");
    expect(nextDeliveryDay([6], "12:00", "2026-12-05", "13:00")).toBe("2026-12-12");
    expect(nextDeliveryDay([], "12:00", "2026-12-05", "09:00")).toBeNull();
  });

  it("orders stops: fixed first, then nearest next, unknown places last", () => {
    const s = (id: string, lat: number | null, lng: number | null, fixed = 0) => ({ id, lat, lng, fixed });
    const order = orderStops([s("far", 34.0, -85.0), s("near", 33.6, -85.3), s("nowhere", null, null), s("first", 33.5, -85.4, 1)], { lat: 33.7, lng: -85.2 });
    expect(order.map((x) => x.id)).toEqual(["first", "near", "far", "nowhere"]);
  });

  it("checks returns and credits", () => {
    const now = new Date("2026-12-05T12:00:00Z");
    expect(canReport({ status: "delivered", delivered_at: "2026-11-20T12:00:00Z", shipped_at: null }, now)).toBe(true);
    expect(canReport({ status: "delivered", delivered_at: "2026-10-01T12:00:00Z", shipped_at: null }, now)).toBe(false);
    expect(canReport({ status: "placed", delivered_at: null, shipped_at: null }, now)).toBe(false);
    const lines = [{ id: "a", qty: 6, alreadyReturned: 2 }];
    expect(cleanReturn({ reason: "damaged", lines: [{ orderLineId: "a", qty: 4 }] }, lines)).toMatchObject({ ok: true, value: { send_back: false, lines: [{ qty: 4 }] } });
    expect(cleanReturn({ reason: "damaged", lines: [{ orderLineId: "a", qty: 5 }] }, lines)).toMatchObject({ ok: false });
    expect(cleanReturn({ reason: "nope", lines: [] }, lines)).toMatchObject({ ok: false });
    expect(creditToUse(5000, 3200)).toBe(3200);
    expect(creditToUse(0, 3200)).toBe(0);
  });
});

import { quote, type Account, type CartVariant } from "./orders";

describe("account credit in a quote", () => {
  const v: CartVariant = { id: "v1", sku: "A", name: "Shampoo", size_label: "", upc: null, retailOnly: false, active: true, wholesale_cents: 1000 };
  const acct = (creditCents: number): Account => ({ tierBp: 0, overrides: new Map(), taxRateBp: 0, resaleExempt: false, terms: "none", creditLimitCents: 0, onHold: false, localDelivery: false, creditCents });
  const s = { freeShipOverCents: 0, flatShipCents: 0, deliveryCents: 0 };
  it("uses credit up to the total", () => {
    expect(quote([{ variantId: "v1", qty: 3 }], new Map([["v1", v]]), acct(500), s, "pickup", "2026-12-05")).toMatchObject({ subtotal: 3000, credit: 500, total: 2500 });
    expect(quote([{ variantId: "v1", qty: 1 }], new Map([["v1", v]]), acct(5000), s, "pickup", "2026-12-05")).toMatchObject({ credit: 1000, total: 0 });
  });
});
