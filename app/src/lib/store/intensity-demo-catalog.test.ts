import { describe, it, expect } from "vitest";
import { intensityDemoProducts, intensityDemoDescriptions, intensityProductArtworkKey } from "./intensity-demo-catalog";
import { clothingVariant, storefrontCards } from "./apparel";
import { luxeCollection } from "./hollywood-luxe";

describe("Intensity demonstration catalog", () => {
  it("uses unique synthetic IDs and valid sample data", () => {
    const products = intensityDemoProducts();
    expect(products).toHaveLength(120);
    expect(new Set(products.map(p => p.id)).size).toBe(products.length);
    for (const p of products) {
      expect(p.id.startsWith("intensity-demo-")).toBe(true);
      expect(p.priceCents).toBeGreaterThan(0);
      expect(p.available).toBeGreaterThan(0);
      expect(intensityDemoDescriptions[p.id]).toBeTruthy();
    }
  });
  it("shares artwork across garment sizes without collapsing inventory IDs", () => {
    expect(intensityProductArtworkKey("hoodie-xl")).toBe("hoodie");
    expect(intensityProductArtworkKey("tee-s")).toBe("tee");
    expect(intensityProductArtworkKey("riviera-teal")).toBe("riviera-teal");
    expect(new Set(intensityDemoProducts().map(p => intensityProductArtworkKey(p.id.replace("intensity-demo-", "")))).size).toBe(45);
  });
  it("offers six sizes for all fifteen garment designs", () => {
    const cards = storefrontCards(intensityDemoProducts()).filter(c => clothingVariant(c.variants[0]));
    expect(cards).toHaveLength(15);
    for (const card of cards) expect(card.variants.map(p => clothingVariant(p)?.size)).toEqual(["XS", "S", "M", "L", "XL", "2XL"]);
    expect(intensityProductArtworkKey("riviera-teal--2xl")).toBe("riviera-teal");
  });
  it("populates every collection and demonstrates every delivery mode", () => {
    const products = intensityDemoProducts();
    expect(new Set(products.map(p => luxeCollection(p.group)?.id))).toEqual(new Set(["haircare", "styling", "apparel", "gifts"]));
    expect(new Set(products.map(p => p.delivery))).toEqual(new Set(["both", "pickup", "shipping"]));
  });
});
