import { describe, expect, it } from "vitest";
import { code128Svg, code128Values, code128Widths } from "./code128";

describe("Code 128", () => {
  it("encodes letters with set B and the right check digit", () => {
    // 104 + 48 + 2·42 + 3·42 + 4·17 + 5·18 + 6·19 + 7·35 = 879; 879 mod 103 = 55.
    expect(code128Values("PJJ123C")).toEqual([104, 48, 42, 42, 17, 18, 19, 35, 55]);
  });
  it("packs even digit runs with set C", () => {
    // 12345678 → start C, 12, 34, 56, 78, check (105 + 12 + 68 + 168 + 312) % 103 = 47.
    expect(code128Values("12345678")).toEqual([105, 12, 34, 56, 78, 47]);
    expect(code128Values("123")[0]).toBe(104);
  });
  it("ends every symbol on the 11-module grid and the stop on 13", () => {
    const w = code128Widths("ABC");
    expect(w.reduce((a, b) => a + b, 0)).toBe(11 * 5 + 13);
    expect(code128Svg("ABC")).toMatch(/^<svg[^>]*viewBox="0 0 88 40"/);
  });
  it("refuses what it can't encode", () => {
    expect(() => code128Values("")).toThrow();
    expect(() => code128Values("café")).toThrow();
  });
});
