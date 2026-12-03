import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("../media", () => ({ mediaUrl: (path?: string) => path ? `https://media.example/${path}` : null }));

import { shopProducts } from "./server";

function catalog() {
  const data = {
    products: [
      { id: "seeded", sku: "OLA-5" },
      { id: "uploaded", sku: "RK-ASC" },
      { id: "untracked", sku: "MER-TOTE" },
      { id: "unknown", sku: "OTHER" },
    ].map((product) => ({ ...product, catalog_type: "retail", on_hand: 2, price_cents: 1200 })),
    product_photos: [{ product_id: "uploaded", path: "uploaded.webp" }],
    shop_order_lines: [],
    demo_rows: [{ row_id: "seeded" }],
  };
  const calls: Record<string, { args: Array<[string, unknown]> }> = {};
  const from = vi.fn((table: keyof typeof data) => {
    const args: Array<[string, unknown]> = [];
    calls[table] = { args };
    const q = {
      select: () => q,
      order: () => q,
      limit: () => q,
      not: () => q,
      gt: () => q,
      eq: (column: string, value: unknown) => { args.push([column, value]); return q; },
      in: (column: string, value: unknown) => { args.push([column, value]); return q; },
      then: (resolve: (result: { data: unknown }) => void) => resolve({ data: data[table] }),
    };
    return q;
  });
  return { db: { from, rpc: async () => ({ data: [] }) } as unknown as SupabaseClient, from, calls };
}

describe("demo shop thumbnails", () => {
  it("uses a bundled photo only for tracked demo items without an uploaded photo", async () => {
    const { db, calls } = catalog();
    const products = await shopProducts(db, "intensity", true);
    expect(products.map(({ photo }) => photo)).toEqual([
      "/demo/shop/ola-5.webp", "https://media.example/uploaded.webp", null, null,
    ]);
    expect(calls.demo_rows.args).toEqual([
      ["business_id", "intensity"], ["tbl", "products"], ["row_id", ["seeded", "untracked"]],
    ]);
  });

  it("leaves other shops and the pickup-order path on the uploaded photos alone", async () => {
    const { db, from } = catalog();
    const products = await shopProducts(db, "another-salon");
    expect(products.map(({ photo }) => photo)).toEqual([null, "https://media.example/uploaded.webp", null, null]);
    expect(from).not.toHaveBeenCalledWith("demo_rows");
  });
});
