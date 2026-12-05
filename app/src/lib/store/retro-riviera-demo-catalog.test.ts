import { describe, it, expect } from "vitest";
import { retroRivieraDemoProducts, retroRivieraDemoDescriptions, isRivieraGroup } from "./retro-riviera-demo-catalog";
import { intensityDemoProducts } from "./intensity-demo-catalog";
import { storefrontCards } from "./apparel";
import { variantOptions } from "./variants";
import { luxeCollection } from "./hollywood-luxe";

describe("Retro Riviera demo expansion", () => {
  const products = retroRivieraDemoProducts();
  it("contains 123 distinct demo SKUs across 37 products with synthetic inventory", () => {
    expect(products).toHaveLength(123);
    expect(new Set([...products, ...intensityDemoProducts()].map(p => p.id)).size).toBe(243);
    expect(storefrontCards(products)).toHaveLength(37);
    expect(products.reduce((n,p) => n + p.available, 0)).toBe(1130);
    expect(new Set(products.map(p => p.photo)).size).toBe(37);
    for (const p of products) {
      expect(p.id.startsWith("intensity-demo-rr-")).toBe(true);
      expect(p.priceCents).toBeGreaterThan(0);
      expect(p.photo).toMatch(/^\/demo\/shop\/retro-riviera\/.+\.webp$/);
      expect(retroRivieraDemoDescriptions[p.id]).toBeTruthy();
      expect(isRivieraGroup(p.group)).toBe(true);
      expect(luxeCollection(p.group)).toBeDefined();
    }
  });
  it("preserves size-based premiums and shoe size variants", () => {
    const cherry = products.filter(p => p.name === "Cherry Bomb");
    expect(cherry.map(p => p.priceCents)).toEqual([6800,6800,6800,6800,7100,7400]);
    expect(cherry.map(p => variantOptions(p)?.Size)).toEqual(["XS","S","M","L","XL","2XL"]);
    expect(products.filter(p => p.name === "Boardwalk Sandals").map(p => variantOptions(p)?.Size)).toEqual(["5","6","7","8","9","10","11"]);
  });
});
