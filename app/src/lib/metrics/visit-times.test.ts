import { describe, expect, it } from "vitest";
import { filterVisits, fmtMinutes, groupTimes, summarizeTimes, visitTimes, type VisitRow } from "./visit-times";

const at = (hm: string) => `2026-12-04T${hm}:00Z`;
const v = (o: Partial<VisitRow>): VisitRow => ({
  id: "v", businessId: "b", staffId: "k", startAt: at("10:00"), endAt: at("11:00"),
  arrivedAt: at("09:55"), startedAt: at("10:05"), checkedOutAt: at("11:10"), services: ["cut"], ...o,
});

describe("visit times", () => {
  it("measures waits, chair and total time against the booking", () => {
    expect(visitTimes(v({}))).toEqual({ booked: 60, waitPastAppt: 5, waitFromArrival: 10, chair: 65, apptToCheckout: 70, total: 75 });
  });

  it("counts waiting from arrival when the client is late", () => {
    expect(visitTimes(v({ arrivedAt: at("10:12"), startedAt: at("10:15") })).waitPastAppt).toBe(3);
  });

  it("leaves out what wasn't tapped, and gaps that can't be right", () => {
    const t = visitTimes(v({ arrivedAt: null, startedAt: null }));
    expect([t.chair, t.waitPastAppt, t.total, t.apptToCheckout]).toEqual([null, null, null, 70]);
    expect(visitTimes(v({ checkedOutAt: "2026-12-05T11:10:00Z" })).chair).toBeNull();
  });

  it("averages and compares with booked time", () => {
    const s = summarizeTimes([
      v({}),
      v({ id: "2", startedAt: at("10:00"), checkedOutAt: at("10:50") }),
      v({ id: "3", arrivedAt: null, startedAt: null }),
    ]);
    expect(s).toMatchObject({ visits: 3, timed: 2, avgBooked: 60, avgChair: 57.5, avgOverBooked: -2.5, withinBooked: 50, startedOnTime: 100 });
  });

  it("filters by stylist and services, and groups", () => {
    const rows = [v({}), v({ id: "2", staffId: "j", services: ["cut", "gloss"] }), v({ id: "3", services: ["gloss"] })];
    expect(filterVisits(rows, { services: ["cut", "gloss"] }).map((r) => r.id)).toEqual(["2"]);
    expect(filterVisits(rows, { staffId: "k" }).map((r) => r.id)).toEqual(["v", "3"]);
    expect(groupTimes(rows, (r) => r.staffId).map((g) => [g.key, g.summary.visits])).toEqual([["k", 2], ["j", 1]]);
  });

  it("formats minutes", () => {
    expect(fmtMinutes(65)).toBe("1 hr 5 min");
    expect(fmtMinutes(-8, true)).toBe("−8 min");
    expect(fmtMinutes(4, true)).toBe("+4 min");
    expect(fmtMinutes(null)).toBe("—");
  });
});
