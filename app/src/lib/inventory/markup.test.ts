import { describe, expect, it } from "vitest";
import { suggestPrice, type Markup, type PriceInputs } from "./markup";
const product: PriceInputs = { costCents: 2000, override: null, vendor: "saloncentric", brand: "Redken", line: "Color", tags: ["Travel"] };
const rules: Markup = { defaultMarkup: 20, rules: [
  { field: "vendor", match: "saloncentric", markup: 40, priority: 5 },
  { field: "tag", match: "travel", markup: 50, priority: 4 },
] };
describe("catalog pricing", () => {
  it("applies priority, then allows an explicit override", () => {
    expect(suggestPrice(product, rules)).toEqual({ price: 3000, reason: "tag · travel", conflict: false });
    expect(suggestPrice({ ...product, override: 2700 }, rules)).toEqual({ price: 2700, reason: "Manual override", conflict: false });
    expect(suggestPrice(product, { ...rules, rules: [] }).price).toBe(2400);
  });
  it("exposes tied contradictory matches", () => {
    expect(suggestPrice(product, { ...rules, rules: [...rules.rules, { field: "brand", match: "REDKEN", markup: 90, priority: 4 }] }))
      .toMatchObject({ conflict: true, price: null });
  });
});
