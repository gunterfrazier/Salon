import { describe, expect, it } from "vitest";
import { cleanClockSettings, cleanFix, hm, hoursBy, wagesFor, weekOf, whereIs } from "./rules";

const salon = { lat: 33.5207, lng: -86.8025 };

describe("on-site check", () => {
  it("counts a phone at the salon as on-site", () => {
    expect(whereIs(salon, { lat: 33.5208, lng: -86.8026, accuracy: 10 }, 150).onSite).toBe(true);
  });
  it("refuses a phone a mile away", () => {
    const w = whereIs(salon, { lat: 33.535, lng: -86.8025, accuracy: 20 }, 150);
    expect(w.onSite).toBe(false);
    expect(w.meters).toBeGreaterThan(1500);
  });
  it("gives a fuzzy reading the benefit of its accuracy, up to 100 m", () => {
    // About 200 m away.
    const near = { lat: 33.5225, lng: -86.8025 };
    expect(whereIs(salon, { ...near, accuracy: 80 }, 150).onSite).toBe(true);
    expect(whereIs(salon, { ...near, accuracy: 5000 }, 50).onSite).toBe(false);
  });
  it("rejects junk readings", () => {
    expect(cleanFix({ lat: "x", lng: 1 })).toBeNull();
    expect(cleanFix({ lat: 95, lng: 1 })).toBeNull();
    expect(cleanFix({ lat: 1, lng: 2 })).toEqual({ lat: 1, lng: 2, accuracy: 9999 });
  });
});

describe("hours and overtime", () => {
  it("weeks run Monday to Sunday", () => {
    expect(weekOf("2026-11-30")).toBe("2026-11-30"); // Monday
    expect(weekOf("2026-12-06")).toBe("2026-11-30"); // Sunday
    expect(weekOf("2026-12-07")).toBe("2026-12-07");
  });

  it("counts overtime past 40 hours in a week, per person", () => {
    const days = ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"].map((date) => ({ staffId: "a", date, minutes: 9 * 60 }));
    const [a] = hoursBy(days, { overtimeAfterHours: 40 });
    expect(a.minutes).toBe(45 * 60);
    expect(a.overtimeMinutes).toBe(5 * 60);
  });

  it("starts fresh each week and can be off", () => {
    const w = [{ staffId: "a", date: "2026-12-06", minutes: 41 * 60 }, { staffId: "a", date: "2026-12-07", minutes: 2 * 60 }];
    expect(hoursBy(w, { overtimeAfterHours: 40 })[0].overtimeMinutes).toBe(60);
    expect(hoursBy(w, { overtimeAfterHours: 0 })[0].overtimeMinutes).toBe(0);
  });

  it("pays regular and overtime minutes", () => {
    // 45h at $15 with 5h at 1.5×: 40×15 + 5×22.50 = $712.50
    expect(wagesFor({ minutes: 45 * 60, overtimeMinutes: 5 * 60 }, 1500, 1.5)).toBe(71250);
    expect(hm(450)).toBe("7h 30m");
  });

  it("cleans settings", () => {
    expect(cleanClockSettings({ on: true, radiusMeters: 5, overtimeRate: 9 })).toMatchObject({ on: true, radiusMeters: 50, overtimeRate: 3, overtimeAfterHours: 40 });
  });
});
