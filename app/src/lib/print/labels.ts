/** Product labels and signs: formats and what goes on each. Pure. */
import type { LabelFormat } from "./jobs";

export interface FormatSpec {
  label: string;
  hint: string;
  /** CSS @page size and margin. */
  page: string;
  margin: string;
  /** Inches for one label, and how many fit on a page (grid columns). */
  w: number;
  h: number;
  cols: number;
  perPage: number;
  gapX: number;
  gapY: number;
  /** Big signs show a photo and a QR code to the online shop. */
  sign: boolean;
}

export const FORMATS: Record<LabelFormat, FormatSpec> = {
  sheet30: { label: "Price stickers, 30 per sheet", hint: "Avery 5160 / 8160 and matching 1 × 2⅝ in labels", page: "letter", margin: "0.5in 0.1875in", w: 2.625, h: 1, cols: 3, perPage: 30, gapX: 0.125, gapY: 0, sign: false },
  thermal: { label: "Label printer, one at a time", hint: "2¼ × 1¼ in labels (Rollo, Zebra, Dymo and similar, with their printer driver)", page: "2.25in 1.25in", margin: "0", w: 2.25, h: 1.25, cols: 1, perPage: 1, gapX: 0, gapY: 0, sign: false },
  shelf: { label: "Shelf edge tags", hint: "3½ × 1¼ in, 16 per letter sheet; cut on the lines and slide into the shelf strip", page: "letter", margin: "0.5in 0.75in", w: 3.5, h: 1.25, cols: 2, perPage: 16, gapX: 0, gapY: 0, sign: false },
  placard: { label: "Retail placard", hint: "4 × 6 in card for a display or easel", page: "4in 6in", margin: "0", w: 4, h: 6, cols: 1, perPage: 1, gapX: 0, gapY: 0, sign: true },
  tent: { label: "Counter tent card", hint: "Letter sheet folded in half to stand on the counter", page: "letter", margin: "0", w: 8.5, h: 11, cols: 1, perPage: 1, gapX: 0, gapY: 0, sign: true },
  hanging: { label: "Hanging sign", hint: "Letter size with a punch mark for a hook or string", page: "letter", margin: "0", w: 8.5, h: 11, cols: 1, perPage: 1, gapX: 0, gapY: 0, sign: true },
};

export interface LabelProduct {
  id: string;
  brand: string;
  line: string | null;
  name: string;
  variant: string | null;
  size: number | null;
  unit: string | null;
  priceCents: number | null;
  barcode: string | null;
  sku: string | null;
}

export interface LabelContent {
  title: string;
  sub: string;
  price: string | null;
  /** What the barcode encodes (the product's barcode, else its SKU), if anything. */
  code: string | null;
}

const price = (c: number) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

export function labelContent(p: LabelProduct, showPrice: boolean): LabelContent {
  const size = p.size ? `${Number(p.size)} ${p.unit === "each" ? "" : p.unit ?? ""}`.trim() : null;
  const code = (p.barcode && /^[\x20-\x7e]{1,48}$/.test(p.barcode) ? p.barcode : null) ?? (p.sku && /^[\x20-\x7e]{1,48}$/.test(p.sku) ? p.sku : null);
  return {
    title: [p.name, p.variant].filter(Boolean).join(" · "),
    sub: [p.brand, p.line, size].filter(Boolean).join(" · "),
    price: showPrice && p.priceCents !== null ? price(p.priceCents) : null,
    code,
  };
}

/** Split labels into pages. */
export function pages<T>(items: T[], perPage: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += perPage) out.push(items.slice(i, i + perPage));
  return out;
}

/** Repeat each product for the number of copies asked (1–100 per product, 600 labels in all). */
export function withCopies<T extends { id: string }>(items: T[], copies: Record<string, number>): T[] {
  const out: T[] = [];
  for (const it of items) {
    const n = Math.max(1, Math.min(100, Math.floor(copies[it.id] ?? 1)));
    for (let i = 0; i < n && out.length < 600; i++) out.push(it);
  }
  return out;
}
