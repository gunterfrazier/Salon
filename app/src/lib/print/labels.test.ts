import { describe, expect, it } from "vitest";
import { cleanPayload, pageFor } from "./jobs";
import { FORMATS, labelContent, pages, withCopies } from "./labels";

const p = { id: "a", brand: "Kenra", line: "Professional", name: "Shine Serum", variant: "2 oz", size: 2, unit: "oz", priceCents: 2400, barcode: "014926112345", sku: "SS-2" };

describe("labels", () => {
  it("fills a label from the product", () => {
    expect(labelContent(p, true)).toEqual({ title: "Shine Serum · 2 oz", sub: "Kenra · Professional · 2 oz", price: "$24", code: "014926112345" });
    expect(labelContent({ ...p, barcode: null, priceCents: 2450 }, true)).toMatchObject({ price: "$24.50", code: "SS-2" });
    expect(labelContent({ ...p, barcode: null, sku: null }, false)).toMatchObject({ price: null, code: null });
  });
  it("lays labels onto pages and repeats copies", () => {
    expect(pages([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(withCopies([{ id: "a" }, { id: "b" }], { a: 3 }).map((x) => x.id)).toEqual(["a", "a", "a", "b"]);
    expect(withCopies([{ id: "a" }], { a: 1000 }).length).toBe(100);
    expect(FORMATS.sheet30.cols * 10).toBe(FORMATS.sheet30.perPage);
  });
  it("checks print jobs and points them at their pages", () => {
    const id = "6b1f0c7e-1d2a-4c3b-9e8f-0a1b2c3d4e5f";
    expect(cleanPayload("labels", { ids: [id, id, "nope"], format: "shelf" })).toEqual({ kind: "labels", ids: [id], format: "shelf", showPrice: true });
    expect(cleanPayload("labels", { ids: [id], format: "poster" })).toBeNull();
    expect(cleanPayload("receipt", { sale: id })).toEqual({ kind: "receipt", sale: id });
    expect(cleanPayload("receipt", {})).toBeNull();
    expect(cleanPayload("gift_card", { card: "x" })).toBeNull();
    expect(pageFor({ kind: "appointment_card", appointment: id })).toBe(`/app/print/appointment-card?appointment=${id}`);
    expect(pageFor({ kind: "labels", ids: [id], format: "tent", showPrice: false })).toBe(`/app/inventory/labels/print?format=tent&price=0&ids=${id}`);
  });
});
