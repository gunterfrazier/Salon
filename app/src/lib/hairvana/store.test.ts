import { describe, expect, it } from "vitest";
import { buildStatements, cleanListingPrice, payableOn, storeCode, storePrice, storeShare, storeShipping } from "./store";

describe("Hairvana store drop-ship", () => {
  it("never sells below the minimum market price", () => {
    expect(storePrice(2400, 2800)).toBe(2800);
    expect(storePrice(3200, 2800)).toBe(3200);
    expect(cleanListingPrice("27.99", 2800)).toMatchObject({ ok: false });
    expect(cleanListingPrice("$32.00", 2800)).toEqual({ ok: true, cents: 3200 });
    expect(cleanListingPrice("30", null)).toMatchObject({ ok: false });
  });

  it("charges Hairvana's shipping rate and works out the salon's share", () => {
    const s = { storeShipCents: 795, storeFreeOverCents: 7500 };
    expect(storeShipping(5000, s)).toBe(795);
    expect(storeShipping(7500, s)).toBe(0);
    // $56 of product + $7.95 shipping, $30 wholesale, $9.10 label → $24.85 to the salon (tax not included).
    expect(storeShare({ subtotal: 5600, shipping: 795, wholesale: 3000, freight: 910 })).toBe(2485);
  });

  it("pays 30 days after delivery", () => {
    expect(payableOn("2026-12-01T15:00:00Z", "2026-12-04T15:00:00Z")).toBe("2027-01-03");
    expect(payableOn("2026-12-01T15:00:00Z", null)).toBe("2027-01-05");
    expect(payableOn(null, null)).toBeNull();
  });

  it("builds statements with clawbacks for refunds after payout", () => {
    const base = { business_id: "a", status: "delivered", payment_status: "paid", refund_payout_id: null };
    const m = buildStatements([
      { ...base, id: "1", payable_on: "2027-01-01", payout_id: null, share: 2000 },
      { ...base, id: "2", payable_on: "2027-02-01", payout_id: null, share: 999 },
      { ...base, id: "3", payable_on: "2026-11-01", payout_id: "p1", share: 1500, payment_status: "refunded" },
      { ...base, id: "4", payable_on: "2026-12-01", payout_id: null, share: 700, payment_status: "refunded" },
    ], "2027-01-10");
    expect(m.get("a")).toEqual({ add: ["1"], clawback: ["3"], amount: 500 });
    expect(storeCode()).toMatch(/^[A-Z2-9]{6}$/);
  });
});
