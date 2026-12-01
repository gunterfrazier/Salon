import { describe, expect, it } from "vitest";
import { cleanConfig, runReport } from "./builder";
import { closeSummary, needsNote, parseCents, variance } from "./close";
import { buildInsights, type ClientInfo } from "./insights";
import { kpiByKey } from "./kpis";
import { parseTarget, scorecard } from "./scorecard";
import type { Report } from "./build";

const report = {
  money: { collected: 1842000, serviceSales: 1536000 },
  appointments: { completed: 200, noShows: 10, online: 110, byStylist: 115 },
  clients: { rebooked: 104 },
  utilizationMinutes: { booked: 14040, open: 18000 },
} as unknown as Report;

describe("scorecard", () => {
  it("reads every metric from the shared report, with counts", () => {
    const rows = scorecard(report, { no_show_rate: 0.05, chair_utilization: 0.8 });
    const get = (k: string) => rows.find((r) => r.def.key === k)!;
    expect(get("net_sales").value).toEqual({ kind: "value", value: 1842000, numerator: 1842000, denominator: null });
    expect(get("average_ticket").value).toMatchObject({ value: 7680 });
    expect(get("chair_utilization").value).toMatchObject({ value: 0.78 });
    expect(get("chair_utilization").status).toBe("below_goal");
    expect(get("no_show_rate").value).toMatchObject({ numerator: 10, denominator: 210 });
    expect(get("no_show_rate").status).toBe("on_goal");
    expect(get("booked_online").status).toBe("no_target");
  });
  it("parses targets in people's units", () => {
    expect(parseTarget(kpiByKey("no_show_rate")!, "5%")).toBe(0.05);
    expect(parseTarget(kpiByKey("average_ticket")!, "$75.50")).toBe(7550);
    expect(parseTarget(kpiByKey("completed_visits")!, "220")).toBe(220);
    expect(parseTarget(kpiByKey("no_show_rate")!, "")).toBeNull();
    expect(parseTarget(kpiByKey("no_show_rate")!, "150")).toBe("invalid");
    expect(parseTarget(kpiByKey("no_show_rate")!, "abc")).toBe("invalid");
  });
});

describe("daily close", () => {
  it("totals tenders and nets cash refunds", () => {
    const s = closeSummary([{ method: "cash", cents: 5000 }, { method: "zelle", cents: 8000 }, { method: "cash", cents: -1000 }]);
    expect(s.cashNet).toBe(4000);
    expect(s.total).toBe(12000);
    expect(s.tenders[0]).toEqual({ method: "zelle", cents: 8000, count: 1 });
  });
  it("finds over and short and asks for a note past a dollar", () => {
    expect(variance(14500, 10000, 4000)).toBe(500);
    expect(needsNote(100)).toBe(false);
    expect(needsNote(-101)).toBe(true);
    expect(parseCents("$145.5")).toBe(14550);
    expect(parseCents("1,000")).toBe(100000);
    expect(parseCents("-3")).toBeNull();
    expect(parseCents("abc")).toBeNull();
  });
});

describe("client insights", () => {
  const c = (id: string, next: string | null = null): ClientInfo => ({ id, name: id, next, canText: true, canEmail: false });
  const clients = new Map(["a", "b", "c", "d"].map((id) => [id, c(id, id === "c" ? "2026-12-10" : null)]));
  const visits = [
    { clientId: "a", date: "2026-08-01", cents: 5000 }, { clientId: "a", date: "2026-08-20", cents: 5000 },
    { clientId: "b", date: "2026-08-05", cents: 3000 },
    { clientId: "c", date: "2026-11-20", cents: 9000 },
    { clientId: "d", date: "2026-03-01", cents: 20000 },
  ];
  it("counts active clients, first visits and a mature return cohort", () => {
    const i = buildInsights(visits, clients, "2026-08-01", "2026-11-30", "2026-12-01");
    expect(i.active).toBe(1);
    expect(i.firstVisits).toBe(3);
    // Only a and b are 60+ days past their first visit; a came back within 30.
    expect(i.cohort).toEqual({ mature: 2, back30: 1, back60: 1 });
  });
  it("builds follow-up segments", () => {
    const i = buildInsights(visits, clients, "2026-08-01", "2026-11-30", "2026-12-01");
    const seg = (k: string) => i.segments.find((s) => s.key === k)!.clients.map((x) => x.id);
    expect(seg("first_no_next")).toEqual(["b"]);
    expect(seg("lapsed").sort()).toEqual(["a", "b", "d"]);
    expect(seg("top")).toEqual(["d"]);
  });
});

describe("report builder", () => {
  const v = (id: string, iso: string, stylist: string, lines: [string, string, number][]) => ({ id, start: new Date(iso), stylist, lines: lines.map(([name, category, cents]) => ({ name, category, cents })) });
  const visits = [
    v("1", "2026-11-02T15:00:00Z", "Maya", [["Cut", "Cuts", 3500], ["Gloss", "Color", 4800]]),
    v("2", "2026-11-03T15:00:00Z", "Kai", [["Cut", "Cuts", 3500]]),
    v("3", "2026-11-10T15:00:00Z", "Maya", [["Gloss", "Color", 4800]]),
  ];
  it("groups without double counting", () => {
    expect(runReport(visits, { measure: "sales", group: "week" }, "America/Chicago")).toEqual([
      { label: "Week of 2026-11-02", sort: "2026-11-02", value: 11800 },
      { label: "Week of 2026-11-09", sort: "2026-11-09", value: 4800 },
    ]);
    expect(runReport(visits, { measure: "visits", group: "category" }, "America/Chicago").map((r) => [r.label, r.value])).toEqual([["Color", 2], ["Cuts", 2]]);
    expect(runReport(visits, { measure: "avg", group: "stylist" }, "America/Chicago").map((r) => [r.label, r.value])).toEqual([["Maya", 6550], ["Kai", 3500]]);
  });
  it("accepts only known measures and groupings", () => {
    expect(cleanConfig({ measure: "sales", group: "week" })).toEqual({ measure: "sales", group: "week" });
    expect(cleanConfig({ measure: "profit", group: "week" })).toBeNull();
    expect(cleanConfig(null)).toBeNull();
  });
});
