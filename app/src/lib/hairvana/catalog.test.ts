import { describe, expect, it } from "vitest";
import { cleanProduct, cleanVariant, margin, money, parseImport, salonPrice, validUpc } from "./catalog";

describe("Hairvana catalog", () => {
  it("reads money and checks barcodes", () => {
    expect(money("$1,200.5")).toBe(120050);
    expect(money("")).toBeNull();
    expect(money("abc")).toBe("invalid");
    expect(validUpc("036000291452")).toBe(true);
    expect(validUpc("036000291453")).toBe(false);
    expect(validUpc("4006381333931")).toBe(true);
  });

  it("cleans a size and catches price mistakes", () => {
    expect(cleanVariant({ sku: "hv-sh-33", wholesale: "12", msrp: "24", map: "19.99", casePack: "6" })).toMatchObject({ ok: true, value: { sku: "HV-SH-33", wholesale_cents: 1200, map_cents: 1999, case_pack: 6 } });
    expect(cleanVariant({ sku: "A", wholesale: "" })).toMatchObject({ ok: false });
    expect(cleanVariant({ sku: "A", wholesale: "10", msrp: "20", map: "25" })).toMatchObject({ ok: false });
    expect(cleanVariant({ sku: "A", wholesale: "10", upc: "123" })).toMatchObject({ ok: false });
    expect(cleanProduct({ name: "Gloss", brandId: "00000000-0000-0000-0000-000000000000" })).toMatchObject({ ok: false });
  });

  it("prices for a salon: its own price, a sale, then the tier discount, and case pricing", () => {
    const v = { wholesale_cents: 1000, case_cents: 5400, case_pack: 6, sale_cents: 800, sale_starts: "2026-12-01", sale_ends: "2026-12-10", cost_cents: 600 };
    expect(salonPrice(v, { today: "2026-12-05" })).toBe(800);
    expect(salonPrice(v, { today: "2026-12-11", tierBp: 1000 })).toBe(900);
    expect(salonPrice(v, { today: "2026-12-11", byCase: true })).toBe(900);
    expect(salonPrice(v, { today: "2026-12-05", override: 750 })).toBe(750);
    expect(margin(600, 900)).toBe(33.3);
  });

  it("reads a vendor price list, flagging bad lines", () => {
    const csv = 'Brand,Product,SKU,Size,Wholesale,MSRP,UPC\nHairvana,"Bond Repair, Shampoo",HV-1,33.8 oz,18.00,36,\nHairvana,Mask,HV-1,8 oz,12,,\nAcme,Gel,AC-9,,abc,,\n';
    const r = parseImport(csv);
    expect(r.missing).toEqual([]);
    expect(r.rows.map((x) => [x.line, x.product, x.error ?? null])).toEqual([[2, "Bond Repair, Shampoo", null], [3, "Mask", "Same SKU as line 2."], [4, "Gel", "check the wholesale price."]]);
    expect(parseImport("Name,Price\nx,1").missing).toEqual(["brand", "sku"]);
  });
});
