import { describe, expect, it } from "vitest";
import { cleanEvaluation, cleanTemplate, DEFAULT_TEMPLATES, fmtMetric, metricDef, overall, parseTarget, readyToSign, verdict } from "./catalog";
import { salonAverage } from "./values";

describe("evaluation templates", () => {
  it("ships new hire, annual and merit templates that pass cleaning", () => {
    expect(DEFAULT_TEMPLATES.map((t) => t.kind)).toEqual(["new_hire", "annual", "merit"]);
    for (const t of DEFAULT_TEMPLATES) expect(cleanTemplate(t)).toMatchObject({ ok: true, value: { name: t.name } });
  });

  it("drops unknown and repeated numbers and needs something to evaluate", () => {
    const r = cleanTemplate({ name: " Mine ", kind: "annual", periodDays: 180, metrics: [{ key: "rebook_rate", goal: 70, benchmark: null }, { key: "rebook_rate", goal: 1, benchmark: 1 }, { key: "nope" as never, goal: 1, benchmark: 1 }], ratings: [{ label: "", help: "" }] });
    expect(r).toMatchObject({ ok: true, value: { name: "Mine", metrics: [{ key: "rebook_rate", goal: 70 }], ratings: [] } });
    expect(cleanTemplate({ name: "x", periodDays: 90, metrics: [], ratings: [] })).toMatchObject({ ok: false });
    expect(cleanTemplate({ name: "x", periodDays: 3, metrics: [{ key: "margin", goal: null, benchmark: null }] })).toMatchObject({ ok: false });
  });
});

describe("comparisons", () => {
  it("knows when lower is better", () => {
    const noShow = metricDef("no_show_rate")!;
    expect(verdict(noShow, 3, 6)).toBe("ahead");
    expect(verdict(metricDef("rebook_rate")!, 55, 70)).toBe("behind");
    expect(verdict(metricDef("rebook_rate")!, 70.4, 70)).toBe("even");
    expect(verdict(noShow, null, 5)).toBeNull();
  });

  it("reads goals as typed and formats them back", () => {
    expect(parseTarget("money", "$1,250")).toBe(125000);
    expect(parseTarget("percent", "70%")).toBe(70);
    expect(parseTarget("percent", "170")).toBe("invalid");
    expect(parseTarget("minutes", "")).toBeNull();
    expect(fmtMetric("money", 125000)).toBe("$1,250");
    expect(fmtMetric("minutes", 4)).toBe("+4 min");
  });

  it("averages totals per stylist but not rates", () => {
    expect(salonAverage({ service_sales: 900000, rebook_rate: 60 }, 3)).toMatchObject({ service_sales: 300000, rebook_rate: 60 });
  });
});

describe("filling one in", () => {
  it("cleans ratings, notes and the merit increase", () => {
    const r = cleanEvaluation({ title: "Annual 2026", periodFrom: "2026-01-01", periodTo: "2026-12-31", ratings: [{ label: "Skill", help: "", score: 4, note: " Great " }, { label: "Care", help: "", score: 9 as never, note: "" }], meritPct: "3.5%" }, true);
    expect(r).toMatchObject({ ok: true, value: { merit_pct: 3.5, ratings: [{ score: 4, note: "Great" }, { score: null }] } });
    expect(readyToSign(r.ok ? r.value.ratings : [])).toMatch(/Care/);
    expect(overall([{ score: 4 }, { score: 5 }, { score: null }])).toBe(4.5);
    expect(cleanEvaluation({ title: "x", periodFrom: "2026-02-01", periodTo: "2026-01-01" }, false)).toMatchObject({ ok: false });
    expect(cleanEvaluation({ title: "x", periodFrom: "2026-01-01", periodTo: "2026-02-01", meritPct: "200" }, true)).toMatchObject({ ok: false });
  });
});

describe("client survey measures", () => {
  it("are on the annual and merit templates and read 1–5 scores", () => {
    expect(DEFAULT_TEMPLATES[1].metrics.map((m) => m.key)).toContain("client_survey_score");
    expect(DEFAULT_TEMPLATES[2].metrics.map((m) => m.key)).toContain("client_book_again");
    expect(parseTarget("score", "4.5")).toBe(4.5);
    expect(parseTarget("score", "6")).toBe("invalid");
    expect(fmtMetric("score", 4.36)).toBe("4.4 / 5");
    expect(verdict(metricDef("client_survey_score")!, 4.6, 4.2)).toBe("ahead");
    expect(salonAverage({ client_surveys: 30, client_survey_score: 4.5 }, 3)).toMatchObject({ client_surveys: 10, client_survey_score: 4.5 });
  });
});
