import type { ShopProduct } from "./rules";

export type VariantOption = { name: string; values: { value: string; fixedCents: number; percent: number }[] };
export type GeneratedVariant = { label: string; sku: string; priceCents: number };
export const MAX_VARIANTS = 100;

export function parseVariantLabel(label: string | null): Record<string, string> | null {
  if (!label) return null;
  const entries = label.split(" | ").map(part => {
    const i = part.indexOf(": ");
    return i > 0 ? [part.slice(0, i).trim(), part.slice(i + 2).trim()] : ["", ""];
  });
  if (entries.some(([k,v]) => !k || !v) || new Set(entries.map(([k]) => k.toLowerCase())).size !== entries.length) return null;
  return Object.fromEntries(entries);
}

/** Percentage adjustments apply to base price, not to one another; fixed amounts are added once. */
export function generateVariants(baseCents: number, prefix: string, axes: VariantOption[]): GeneratedVariant[] {
  if (!Number.isSafeInteger(baseCents) || baseCents < 0 || baseCents >= 10000000) throw Error("Enter a valid base price.");
  if (!/^[a-zA-Z0-9_-]{1,48}$/.test(prefix)) throw Error("Enter a unique SKU prefix (letters, numbers, hyphens).");
  if (!axes.length || axes.length > 4) throw Error("Enter one to four option types.");
  const names = new Set<string>();
  let combinations = [{ parts: [] as string[], fixed: 0, percent: 0 }];
  for (const axis of axes) {
    const name = axis.name.trim();
    if (!name || name.length > 24 || /[:|]/.test(name) || names.has(name.toLowerCase())) throw Error("Use distinct option names without colons or pipes.");
    names.add(name.toLowerCase());
    if (!axis.values.length || combinations.length * axis.values.length > MAX_VARIANTS) throw Error("Generate between 1 and 100 combinations at a time.");
    const values = new Set<string>();
    for (const v of axis.values) {
      const value = v.value.trim();
      if (!value || value.length > 32 || /[:|]/.test(value) || values.has(value.toLowerCase())) throw Error("Use distinct option values without colons or pipes.");
      values.add(value.toLowerCase());
      if (!Number.isSafeInteger(v.fixedCents) || Math.abs(v.fixedCents) >= 10000000 || !Number.isFinite(v.percent) || Math.abs(v.percent) > 1000) throw Error("Enter valid price adjustments.");
    }
    combinations = combinations.flatMap(c => axis.values.map(v => ({ parts: [...c.parts, name + ": " + v.value.trim()], fixed: c.fixed + v.fixedCents, percent: c.percent + v.percent })));
  }
  return combinations.map((c,i) => {
    const label = c.parts.join(" | ");
    const priceCents = Math.round(baseCents * (1 + c.percent / 100)) + c.fixed;
    if (label.length > 80 || priceCents < 0 || priceCents >= 10000000) throw Error("Variant label is too long or price is out of range.");
    return { label, sku: prefix + "-" + String(i+1).padStart(3,"0"), priceCents };
  });
}

export function variantOptions(p: ShopProduct): Record<string,string> | null {
  return parseVariantLabel(p.variant);
}
