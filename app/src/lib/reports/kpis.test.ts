import { describe, expect, it } from "vitest";
import { KPIS, kpiByKey, kpiValue, maturityCutoff, targetStatus } from "./kpis";

describe("KPI catalog", () => {
  it("has unique keys and states a denominator for every rate", () => {
    const keys = KPIS.map((k) => k.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const k of KPIS) if (k.unit === "percent") expect("denominator" in k && k.denominator).toBeTruthy();
  });
  it("computes rates with their counts and hides tiny samples", () => {
    const util = kpiByKey("chair_utilization")!;
    expect(kpiValue(util, 2340, 3000)).toEqual({ kind: "value", value: 0.78, numerator: 2340, denominator: 3000 });
    expect(kpiValue(util, 3, 4)).toEqual({ kind: "too_few", numerator: 3, denominator: 4 });
    expect(kpiValue(util, 0, 0)).toEqual({ kind: "none" });
    expect(kpiValue(kpiByKey("net_sales")!, 1842000)).toEqual({ kind: "value", value: 1842000, numerator: 1842000, denominator: null });
  });
  it("judges targets in the right direction", () => {
    const noShow = kpiByKey("no_show_rate")!;
    expect(targetStatus(noShow, kpiValue(noShow, 10, 225), 0.05)).toBe("on_goal");
    expect(targetStatus(noShow, kpiValue(noShow, 20, 225), 0.05)).toBe("below_goal");
    const util = kpiByKey("chair_utilization")!;
    expect(targetStatus(util, kpiValue(util, 2340, 3000), 0.8)).toBe("below_goal");
    expect(targetStatus(util, kpiValue(util, 2340, 3000), null)).toBe("no_target");
    expect(targetStatus(util, { kind: "none" }, 0.8)).toBe("no_data");
  });
  it("only counts mature rows for maturing metrics", () => {
    expect(maturityCutoff(kpiByKey("first_return_60d")!, "2026-11-28")).toBe("2026-09-29");
    expect(maturityCutoff(kpiByKey("net_sales")!, "2026-11-28")).toBeNull();
  });
});
