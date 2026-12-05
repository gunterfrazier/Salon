import { describe, expect, it } from "vitest";
import { cleanAddress, dueOn, nextSteps, quote, reorderSuggestions, termsCheck, type Account, type CartVariant } from "./orders";

const v = (id: string, extra: Partial<CartVariant> = {}): CartVariant => ({ id, sku: id.toUpperCase(), name: `Item ${id}`, size_label: "", upc: null, wholesale_cents: 1000, cost_cents: 500, retailOnly: false, active: true, ...extra });
const acct: Account = { tierBp: 1000, overrides: new Map(), taxRateBp: 800, resaleExempt: false, terms: "net30", creditLimitCents: 50000, onHold: false, localDelivery: false };
const s = { freeShipOverCents: 15000, flatShipCents: 1295, deliveryCents: 500 };

describe("supply orders", () => {
  it("prices a cart with the tier, tax and shipping", () => {
    const vars = new Map([["a", v("a")], ["b", v("b", { retailOnly: true, case_pack: 6, case_cents: 4800 })]]);
    const q = quote([{ variantId: "a", qty: 2 }, { variantId: "b", qty: 6 }], vars, acct, s, "ship", "2026-12-05");
    expect(q.lines.map((l) => l.unit_cents)).toEqual([900, 800]);
    expect(q).toMatchObject({ subtotal: 6600, shipping: 1295, tax: 528, total: 8423, problems: [] });
    const exempt = quote([{ variantId: "b", qty: 1 }], vars, { ...acct, resaleExempt: true }, s, "pickup", "2026-12-05");
    expect(exempt).toMatchObject({ tax: 0, shipping: 0 });
    expect(quote([{ variantId: "a", qty: 20 }], vars, acct, s, "ship", "2026-12-05").shipping).toBe(0);
  });

  it("drops items no longer sold and flags delivery that isn't set up", () => {
    const q = quote([{ variantId: "a", qty: 1 }, { variantId: "z", qty: 1 }], new Map([["a", v("a", { active: false })]]), acct, s, "delivery", "2026-12-05");
    expect(q.lines).toEqual([]);
    expect(q.problems.length).toBe(3);
  });

  it("checks net terms and due dates", () => {
    expect(termsCheck(acct, 40000, 9000)).toEqual({ ok: true });
    expect(termsCheck(acct, 45000, 9000)).toMatchObject({ ok: false });
    expect(termsCheck({ ...acct, onHold: true }, 0, 1)).toMatchObject({ ok: false });
    expect(termsCheck({ ...acct, terms: "none" }, 0, 1)).toMatchObject({ ok: false });
    expect(dueOn("net30", "2026-12-05")).toBe("2027-01-04");
    expect(dueOn("none", "2026-12-05")).toBeNull();
  });

  it("knows the next steps for an order", () => {
    expect(nextSteps("processing", "pickup")).toEqual(["ready_for_pickup", "cancelled"]);
    expect(nextSteps("shipped", "ship")).toEqual(["delivered"]);
    expect(nextSteps("delivered", "ship")).toEqual([]);
  });

  it("suggests reorders from low stock that matches by UPC or SKU", () => {
    const products = [
      { name: "Shampoo", barcode: "036000291452", sku: null, on_hand: 1, min_qty: 2, max_qty: 6 },
      { name: "Gel", barcode: null, sku: "hv-gel", on_hand: 0, min_qty: 3, max_qty: null },
      { name: "Plenty", barcode: null, sku: "HV-X", on_hand: 9, min_qty: 2, max_qty: null },
      { name: "Not ours", barcode: "999", sku: null, on_hand: 0, min_qty: 1, max_qty: null },
    ];
    expect(reorderSuggestions(products, [{ id: "s", upc: "036000291452", sku: "HV-SH" }, { id: "g", upc: null, sku: "HV-GEL" }, { id: "x", upc: null, sku: "HV-X" }])).toEqual([
      { variantId: "s", qty: 5, product: "Shampoo" },
      { variantId: "g", qty: 6, product: "Gel" },
    ]);
  });

  it("checks addresses", () => {
    expect(cleanAddress({ line1: "1 Main St", city: "Ranburne", state: "al", postal_code: "36273" })).toMatchObject({ state: "AL" });
    expect(cleanAddress({ line1: "1 Main", city: "X", state: "Alabama", postal_code: "1" })).toBeNull();
  });
});
