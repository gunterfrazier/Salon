import { describe, expect, it } from "vitest";
import { groupCosts, summarizeCosts, visitCost } from "./costs";

const base = { revenueCents: 10000, minutes: 90, loggedMaterialsCents: null, standardMaterialsCents: 800 };

describe("visit costs", () => {
  it("costs commission stylists their share of revenue", () => {
    expect(visitCost({ ...base, pay: { payType: "commission", commissionPct: 45, hourlyCents: null } })).toEqual({ revenueCents: 10000, laborCents: 4500, materialsCents: 800, materialsFrom: "standard", profitCents: 4700 });
  });

  it("costs hourly stylists their rate for the time, and both for hourly + commission", () => {
    expect(visitCost({ ...base, pay: { payType: "hourly", commissionPct: null, hourlyCents: 2000 } }).laborCents).toBe(3000);
    expect(visitCost({ ...base, pay: { payType: "hourly_commission", commissionPct: 10, hourlyCents: 1600 } }).laborCents).toBe(2400 + 1000);
  });

  it("costs booth renters nothing, and uses logged materials over the standard cost", () => {
    const c = visitCost({ ...base, loggedMaterialsCents: 1234, pay: { payType: "booth_rent", commissionPct: null, hourlyCents: null } });
    expect(c).toMatchObject({ laborCents: 0, materialsCents: 1234, materialsFrom: "logged", profitCents: 8766 });
  });

  it("adds up, with margins and per-visit averages", () => {
    const a = visitCost({ ...base, pay: { payType: "commission", commissionPct: 40, hourlyCents: null } });
    const b = visitCost({ ...base, revenueCents: 5000, loggedMaterialsCents: 200, pay: null });
    const s = summarizeCosts([a, b]);
    expect(s).toMatchObject({ visits: 2, revenueCents: 15000, laborCents: 4000, materialsCents: 1000, profitCents: 10000, margin: 66.7, laborPct: 26.7, loggedVisits: 1 });
    expect(s.perVisit).toEqual({ revenueCents: 7500, laborCents: 2000, materialsCents: 500, profitCents: 5000 });
    expect(summarizeCosts([]).margin).toBeNull();
    expect(groupCosts([a, b], (c) => (c.laborCents ? "k" : "j"), (c) => c).map((g) => g.key)).toEqual(["k", "j"]);
  });
});
