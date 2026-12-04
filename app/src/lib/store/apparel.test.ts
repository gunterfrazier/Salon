import { describe, expect, it } from "vitest";
import { clothingVariant, storefrontCards, productDisplayName } from "./apparel";
import type { ShopProduct } from "./rules";

const item = (id: string, variant: string, group = "Apparel"): ShopProduct => ({
  id, name: "Sample tee", brand: "Sample", group, variant, priceCents: 3000, available: 2, photo: null, delivery: "both",
});
describe("storefront clothing sizes", () => {
  it("sorts sizes and preserves each SKU and stock", () => {
    const cards = storefrontCards([item("l", "Black / L"), {...item("s", "Black / S"), available: 0}, item("m", "Black / M")]);
    expect(cards).toHaveLength(1);
    expect(cards[0].variants.map(p => p.id)).toEqual(["s", "m", "l"]);
    expect(cards[0].variants[0].available).toBe(0);
  });
  it("keeps colors and duplicate-size SKUs separate", () => {
    expect(storefrontCards([item("a", "Black / S"), item("b", "Pink / S"), item("c", "Black / S")])).toHaveLength(3);
  });
  it("does not interpret haircare sizes as clothing", () => {
    expect(clothingVariant(item("a", "XL", "Shampoo"))).toBeNull();
    expect(clothingVariant(item("b", "10 fl oz"))).toBeNull();
  });
  it("shows size in the cart label and normalizes XXL", () => {
    const p = item("a", "Black / XXL");
    expect(clothingVariant(p)).toEqual({color: "Black", size: "2XL"});
    expect(productDisplayName(p)).toBe("Sample tee · Black / XXL");
  });
});
