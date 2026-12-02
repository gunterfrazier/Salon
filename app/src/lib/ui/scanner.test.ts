import { describe, expect, it } from "vitest";
import { ScanDetector } from "./scanner";

const feed = (d: ScanDetector, keys: string[], start: number, gap: number) => {
  let out: string | null = null;
  keys.forEach((k, i) => { const r = d.key(k, start + i * gap); if (r) out = r; });
  return out;
};

describe("hardware barcode scanner", () => {
  it("reads a fast burst ending in Enter", () => {
    expect(feed(new ScanDetector(), [..."0074469484128", "Enter"], 1000, 8)).toBe("0074469484128");
  });
  it("ignores people typing", () => {
    expect(feed(new ScanDetector(), [..."12345", "Enter"], 1000, 120)).toBeNull();
  });
  it("ignores short bursts and keys like Shift", () => {
    expect(feed(new ScanDetector(), [..."12", "Enter"], 1000, 5)).toBeNull();
    expect(feed(new ScanDetector(), ["Shift", ..."AB12", "Enter"], 1000, 5)).toBe("AB12");
  });
  it("starts over after a pause", () => {
    const d = new ScanDetector();
    d.key("x", 1000);
    expect(feed(d, [..."98765", "Enter"], 2000, 6)).toBe("98765");
  });
});
