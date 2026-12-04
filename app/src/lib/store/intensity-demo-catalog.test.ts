import { describe, it, expect } from "vitest";
import { intensityDemoProducts, intensityDemoDescriptions } from "./intensity-demo-catalog";
import { luxeCollection } from "./hollywood-luxe";

describe("Intensity demonstration catalog", () => {
  it("uses unique synthetic IDs and valid sample data", () => {
    const products = intensityDemoProducts();
    expect(products).toHaveLength(25);
    expect(new Set(products.map(p => p.id)).size).toBe(products.length);
    for (const p of products) {
      expect(p.id.startsWith("intensity-demo-")).toBe(true);
      expect(p.priceCents).toBeGreaterThan(0);
      expect(p.available).toBeGreaterThan(0);
      expect(intensityDemoDescriptions[p.id]).toBeTruthy();
    }
  });
  it("populates every collection and demonstrates every delivery mode", () => {
    const products = intensityDemoProducts();
    expect(new Set(products.map(p => luxeCollection(p.group)?.id))).toEqual(new Set(["haircare", "styling", "apparel", "gifts"]));
    expect(new Set(products.map(p => p.delivery))).toEqual(new Set(["both", "pickup", "shipping"]));
  });
});
