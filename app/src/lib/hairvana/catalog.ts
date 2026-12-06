/**
 * Hairvana catalog rules: categories, safety flags, cleaning what HQ types,
 * barcode checks, the price a salon pays, margins, and spreadsheet import.
 * Money is in cents throughout.
 */

export const CATEGORIES = [
  { key: "color", label: "Color" },
  { key: "developer", label: "Developer" },
  { key: "lightener", label: "Lightener" },
  { key: "care", label: "Shampoo and conditioner" },
  { key: "treatment", label: "Treatments" },
  { key: "styling", label: "Styling" },
  { key: "texture", label: "Texture and perms" },
  { key: "tools", label: "Tools" },
  { key: "disposables", label: "Disposables" },
  { key: "sanitation", label: "Sanitation" },
  { key: "other", label: "Other" },
] as const;
export const categoryLabel = (k: string) => CATEGORIES.find((c) => c.key === k)?.label ?? "Other";

export const HAZMAT = [
  { key: "none", label: "Not hazardous" },
  { key: "limited", label: "Limited quantity (ships with a label)" },
  { key: "ground_only", label: "Ground shipping only (aerosols, flammables)" },
] as const;

const clip = (s: unknown, n: number) => String(s ?? "").trim().slice(0, n);

/** "$12.50", "12.5", "1,200" → cents; blank → null; nonsense → "invalid". */
export function money(raw: unknown): number | null | "invalid" {
  const t = String(raw ?? "").replace(/[$,\s]/g, "");
  if (!t) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return "invalid";
  return Math.round(Number(t) * 100);
}
export const dollars = (c: number | null | undefined) => (c === null || c === undefined ? "" : (c / 100).toFixed(2));
export const fmt = (c: number | null | undefined) => (c === null || c === undefined ? "—" : `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);

/** UPC-A / EAN-8 / EAN-13 / GTIN-14 check digit. */
export function validUpc(code: string): boolean {
  if (!/^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(code)) return false;
  const d = code.split("").map(Number);
  const check = d.pop()!;
  const sum = d.reverse().reduce((a, n, i) => a + n * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

export interface VariantInput {
  id?: string | null;
  sku: string;
  upc: string;
  size: string;
  color: string;
  casePack: string | number;
  weightOz: string;
  cost: string;
  wholesale: string;
  casePrice: string;
  sale: string;
  saleStarts: string;
  saleEnds: string;
  msrp: string;
  map: string;
  active: boolean;
}

export function cleanVariant(v: Partial<VariantInput>, n = 1) {
  const where = `Size ${n}`;
  const sku = clip(v.sku, 40).toUpperCase();
  if (!/^[A-Z0-9._-]{1,40}$/.test(sku)) return { ok: false as const, error: `${where}: the SKU can use letters, numbers, dots and dashes.` };
  const upc = clip(v.upc, 14).replace(/\s/g, "");
  if (upc && !validUpc(upc)) return { ok: false as const, error: `${where}: that UPC isn't valid (check the digits).` };
  const m: Record<string, number | null> = {};
  for (const [k, label] of [["cost", "our cost"], ["wholesale", "wholesale price"], ["casePrice", "case price"], ["sale", "sale price"], ["msrp", "suggested retail"], ["map", "minimum advertised price"]] as const) {
    const x = money(v[k]);
    if (x === "invalid") return { ok: false as const, error: `${where}: check the ${label}.` };
    m[k] = x;
  }
  if (m.wholesale === null) return { ok: false as const, error: `${where}: add the wholesale price.` };
  const casePack = Math.round(Number(v.casePack || 1));
  if (!Number.isFinite(casePack) || casePack < 1 || casePack > 1000) return { ok: false as const, error: `${where}: the case pack is how many come in a case (1 or more).` };
  if (m.map !== null && m.msrp !== null && m.map > m.msrp) return { ok: false as const, error: `${where}: the minimum advertised price can't be above suggested retail.` };
  const date = (s: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s ?? "")) ? String(s) : null);
  const saleStarts = date(v.saleStarts), saleEnds = date(v.saleEnds);
  if (saleStarts && saleEnds && saleEnds < saleStarts) return { ok: false as const, error: `${where}: the sale ends before it starts.` };
  const w = Number(String(v.weightOz ?? "").trim());
  return {
    ok: true as const,
    value: {
      sku, upc: upc || null, size_label: clip(v.size, 40), color_label: clip(v.color, 40), case_pack: casePack,
      weight_oz: String(v.weightOz ?? "").trim() && Number.isFinite(w) && w >= 0 ? Math.round(w * 100) / 100 : null,
      cost_cents: m.cost, wholesale_cents: m.wholesale!, case_cents: m.casePrice, sale_cents: m.sale, sale_starts: m.sale !== null ? saleStarts : null, sale_ends: m.sale !== null ? saleEnds : null,
      msrp_cents: m.msrp, map_cents: m.map, active: v.active !== false,
    },
  };
}

export interface ProductInput {
  brandId: string;
  name: string;
  description: string;
  category: string;
  professional: boolean;
  retail: boolean;
  storeDropship: boolean;
  hazmat: string;
  ingredients: string;
  active: boolean;
  /** Who ships it: our warehouse, or the vendor straight to the salon. */
  fulfilledBy?: "warehouse" | "vendor";
}

export function cleanProduct(p: Partial<ProductInput>) {
  const name = clip(p.name, 160).replace(/\s+/g, " ");
  if (!name) return { ok: false as const, error: "Give the product a name." };
  if (!/^[0-9a-f-]{36}$/i.test(String(p.brandId ?? ""))) return { ok: false as const, error: "Pick a brand." };
  if (!p.professional && !p.retail && !p.storeDropship) return { ok: false as const, error: "Pick at least one place it's sold." };
  return {
    ok: true as const,
    value: {
      brand_id: p.brandId!, name, description: clip(p.description, 5000),
      category: CATEGORIES.some((c) => c.key === p.category) ? p.category! : "other",
      professional: !!p.professional, retail: !!p.retail, store_dropship: !!p.storeDropship,
      hazmat: HAZMAT.some((h) => h.key === p.hazmat) ? p.hazmat! : "none",
      ingredients: clip(p.ingredients, 5000), active: p.active !== false,
      fulfilled_by: p.fulfilledBy === "vendor" ? "vendor" : "warehouse",
    },
  };
}

export interface PriceVariant {
  wholesale_cents: number;
  case_cents?: number | null;
  case_pack?: number;
  sale_cents?: number | null;
  sale_starts?: string | null;
  sale_ends?: string | null;
  cost_cents?: number | null;
}

/** Is the sale price on today? */
export function onSale(v: PriceVariant, today: string): boolean {
  return v.sale_cents !== null && v.sale_cents !== undefined && (!v.sale_starts || v.sale_starts <= today) && (!v.sale_ends || v.sale_ends >= today);
}

/**
 * What a salon pays for one: its own price if it has one; otherwise the sale or
 * wholesale price less its tier's discount. Buying by the case uses the case
 * price per each when that's lower. A sale price is never discounted further.
 */
export function salonPrice(v: PriceVariant, opts: { tierBp?: number; override?: number | null; today: string; byCase?: boolean }): number {
  if (opts.override !== null && opts.override !== undefined) return opts.override;
  if (onSale(v, opts.today)) return v.sale_cents!;
  let each = Math.round(v.wholesale_cents * (1 - (opts.tierBp ?? 0) / 10000));
  if (opts.byCase && v.case_cents && v.case_pack && v.case_pack > 1) each = Math.min(each, Math.round(v.case_cents / v.case_pack));
  return each;
}

/** Margin on a price, 0–100 (null without our cost). */
export function margin(cost: number | null | undefined, price: number): number | null {
  if (cost === null || cost === undefined || price <= 0) return null;
  return Math.round(((price - cost) / price) * 1000) / 10;
}

/** Plain CSV (quoted fields allowed). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

const HEADERS: Record<string, string[]> = {
  brand: ["brand"], product: ["product", "name", "product name", "item"], category: ["category", "type"],
  sku: ["sku", "item number", "item #", "part number"], upc: ["upc", "barcode", "ean", "gtin"], size: ["size"], color: ["color", "shade"],
  casePack: ["case pack", "pack", "case qty", "units per case"], cost: ["cost", "our cost", "net cost"], wholesale: ["wholesale", "price", "salon price"],
  casePrice: ["case price"], msrp: ["msrp", "retail", "suggested retail"], map: ["map", "minimum advertised price"],
};

export interface ImportRow { line: number; brand: string; product: string; category: string; variant: Partial<VariantInput>; error?: string }

/** A vendor price list as rows to preview: one row per size/SKU. */
export function parseImport(text: string): { rows: ImportRow[]; missing: string[] } {
  const all = parseCsv(text);
  if (!all.length) return { rows: [], missing: ["brand", "product", "sku", "wholesale"] };
  const head = all[0].map((h) => h.trim().toLowerCase());
  const col: Record<string, number> = {};
  for (const [k, names] of Object.entries(HEADERS)) {
    const i = head.findIndex((h) => names.includes(h));
    if (i >= 0) col[k] = i;
  }
  const missing = ["brand", "product", "sku", "wholesale"].filter((k) => col[k] === undefined);
  if (missing.length) return { rows: [], missing };
  const get = (r: string[], k: string) => (col[k] === undefined ? "" : (r[col[k]] ?? "").trim());
  const rows = all.slice(1).map((r, i): ImportRow => {
    const variant: Partial<VariantInput> = { sku: get(r, "sku"), upc: get(r, "upc"), size: get(r, "size"), color: get(r, "color"), casePack: get(r, "casePack") || 1, cost: get(r, "cost"), wholesale: get(r, "wholesale"), casePrice: get(r, "casePrice"), msrp: get(r, "msrp"), map: get(r, "map"), active: true };
    const row: ImportRow = { line: i + 2, brand: get(r, "brand"), product: get(r, "product"), category: get(r, "category").toLowerCase(), variant };
    if (!row.brand || !row.product) row.error = "Needs a brand and a product name.";
    else {
      const c = cleanVariant(variant);
      if (!c.ok) row.error = c.error.replace(/^Size 1: /, "");
    }
    return row;
  });
  const seen = new Map<string, number>();
  for (const r of rows) {
    const k = String(r.variant.sku ?? "").toUpperCase();
    if (!k || r.error) continue;
    if (seen.has(k)) r.error = `Same SKU as line ${seen.get(k)}.`;
    else seen.set(k, r.line);
  }
  return { rows, missing: [] };
}
