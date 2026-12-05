import { describe, expect, it } from "vitest";
import { isGround, parcelOz, pickPlan, poSuggestions, stockSummary, type Lot } from "./warehouse";

const lot = (id: string, v: string, on: number, expires: string | null, bin = "A1", received = "2026-01-01"): Lot => ({ id, variant_id: v, lot: `L${id}`, expires_on: expires, bin, on_hand: on, received_at: received });

describe("warehouse", () => {
  it("sums stock, held stock and short-dated stock", () => {
    const s = stockSummary([lot("1", "v", 5, "2026-12-20"), lot("2", "v", 10, "2027-09-01"), lot("3", "v", 2, "2026-11-01"), lot("4", "v", 0, null)], 4, "2026-12-05");
    expect(s).toEqual({ onHand: 17, reserved: 4, available: 13, nextExpiry: "2026-11-01", shortDated: 5, expired: 2 });
  });

  it("suggests purchase orders by vendor, counting what's already ordered", () => {
    const m = poSuggestions([
      { id: "a", vendorId: "x", available: 3, onOrder: 0, reorderPoint: 5, reorderQty: 12, cost: 400 },
      { id: "b", vendorId: "x", available: 3, onOrder: 12, reorderPoint: 5, reorderQty: 12, cost: 400 },
      { id: "c", vendorId: "y", available: -4, onOrder: 0, reorderPoint: 2, reorderQty: 3, cost: null },
      { id: "d", vendorId: null, available: 0, onOrder: 0, reorderPoint: 5, reorderQty: 1, cost: 1 },
    ]);
    expect(m.get("x")).toEqual([{ variantId: "a", qty: 12, cost: 400 }]);
    expect(m.get("y")).toEqual([{ variantId: "c", qty: 7, cost: 0 }]);
  });

  it("plans picks oldest-expiring first, sorted by bin, with shortfalls", () => {
    const lots = [lot("1", "v", 3, "2027-05-01", "B2"), lot("2", "v", 2, "2027-01-01", "A3"), lot("3", "w", 1, null, "A1")];
    const p = pickPlan([{ variantId: "v", sku: "V", name: "Vee", qty: 4 }, { variantId: "w", sku: "W", name: "Dub", qty: 3 }], lots);
    expect(p.map((x) => [x.bin, x.sku, x.qty])).toEqual([["A1", "W", 1], ["A3", "V", 2], ["B2", "V", 2]]);
    expect(p.short).toEqual([{ sku: "W", qty: 2 }]);
  });

  it("weighs parcels and finds ground services", () => {
    expect(parcelOz([{ qty: 2, weightOz: 11 }, { qty: 1, weightOz: null }], 8)).toBe(38);
    expect(isGround("USPS", "GroundAdvantage")).toBe(true);
    expect(isGround("UPS", "Ground")).toBe(true);
    expect(isGround("FedEx", "FEDEX_GROUND")).toBe(true);
    expect(isGround("USPS", "Priority")).toBe(false);
  });
});
