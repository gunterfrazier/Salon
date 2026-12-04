import type { ShopProduct } from "./rules";
import { variantOptions } from "./variants";

/** Clothing sizes live in the SKU's variant label, not the numeric volume field. */
export const CLOTHING_SIZES = ["XXS", "XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL"] as const;
const apparelGroups = new Set(["apparel", "clothing", "retro glam", "retro riviera", "swimwear", "beachwear", "merchandise"]);

export function clothingVariant(p: ShopProduct): { size: string; color: string } | null {
  if (!apparelGroups.has((p.group ?? "").trim().toLowerCase())) return null;
  const parts = (p.variant ?? "").split(/\s*\/\s*/);
  const raw = parts[parts.length - 1].trim().toUpperCase();
  const size = raw === "XXL" ? "2XL" : raw === "XXXL" ? "3XL" : raw;
  if (!(CLOTHING_SIZES as readonly string[]).includes(size)) return null;
  return { size, color: parts.slice(0, -1).join(" / ").trim() };
}

export function storefrontCards<T extends ShopProduct>(products: T[]): { id: string; variants: T[] }[] {
  const groups = new Map<string, { id: string; variants: T[] }>();
  for (const p of products) {
    const v = clothingVariant(p);
    const options = variantOptions(p);
    const key = options ? JSON.stringify([p.brand, p.name, p.group, Object.keys(options).sort()]) : v ? JSON.stringify([p.brand, p.name, p.group, v.color]) : JSON.stringify([p.id]);
    const existing = groups.get(key);
    // Duplicate size labels can describe distinct products. Never hide a SKU.
    if (existing && ((options && !existing.variants.some(q => { const other = variantOptions(q); return other && Object.keys(options).every(k => other[k] === options[k]); })) || (v && !options && !existing.variants.some(q => clothingVariant(q)?.size === v.size)))) {
      existing.variants.push(p);
    } else {
      groups.set(existing ? JSON.stringify([p.id]) : key, { id: p.id, variants: [p] });
    }
  }
  return [...groups.values()].map(card => ({
    ...card,
    variants: card.variants.sort((a, b) => CLOTHING_SIZES.indexOf(clothingVariant(a)?.size as typeof CLOTHING_SIZES[number]) - CLOTHING_SIZES.indexOf(clothingVariant(b)?.size as typeof CLOTHING_SIZES[number])),
  }));
}

export function productDisplayName(p: Pick<ShopProduct, "name" | "variant">) {
  return [p.name, p.variant].filter(Boolean).join(" · ");
}
