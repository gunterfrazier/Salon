import { describe, expect, it } from "vitest";
import { guestFunnel, isBookingStep, setupSummary } from "./pilot";

describe("setup summary", () => {
  it("counts finished and launched setups, the middle time to launch, and where open ones are", () => {
    const s = setupSummary([
      { step: "review", startedAt: "2026-12-01T10:00:00Z", completedAt: "2026-12-01T12:00:00Z", launchedAt: "2026-12-01T12:00:00Z" },
      { step: "review", startedAt: "2026-12-01T10:00:00Z", completedAt: "2026-12-02T10:00:00Z", launchedAt: "2026-12-01T16:00:00Z" },
      { step: "services", startedAt: "2026-12-01T10:00:00Z", completedAt: null, launchedAt: null },
      { step: "services", startedAt: "2026-12-01T10:00:00Z", completedAt: null, launchedAt: null },
      { step: "team", startedAt: "2026-12-01T10:00:00Z", completedAt: null, launchedAt: null },
    ]);
    expect(s).toEqual({ started: 5, completed: 2, launched: 2, medianHoursToLaunch: 4, openByStep: { services: 2, team: 1 } });
  });

  it("has no time to launch when nobody launched", () => {
    expect(setupSummary([]).medianHoursToLaunch).toBeNull();
  });
});

describe("guest funnel", () => {
  it("adds up days for one layout and shows how many continued", () => {
    const rows = [
      { layout: "photo", step: "services", count: 60 },
      { layout: "photo", step: "services", count: 40 },
      { layout: "photo", step: "when", count: 50 },
      { layout: "photo", step: "details", count: 20 },
      { layout: "photo", step: "booked", count: 15 },
      { layout: "classic", step: "services", count: 999 },
    ];
    expect(guestFunnel(rows, "photo")).toEqual([
      { step: "services", count: 100, kept: null },
      { step: "when", count: 50, kept: 50 },
      { step: "details", count: 20, kept: 40 },
      { step: "booked", count: 15, kept: 75 },
    ]);
    expect(guestFunnel([], "classic").every((s) => s.count === 0 && s.kept === null)).toBe(true);
  });

  it("accepts only known steps", () => {
    expect(isBookingStep("when")).toBe(true);
    expect(isBookingStep("drop table")).toBe(false);
  });
});
