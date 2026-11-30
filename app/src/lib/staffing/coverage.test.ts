import { describe, expect, it } from "vitest";
import { dayCoverage, projectedMinutes, validateStaffingRules, type CoverageShift, type StaffingRules } from "./coverage";

const monday = "2026-11-30";
const saturday = "2026-12-05";
const rules: StaffingRules = {
  templates: [
    { weekdays: [1, 2, 3, 4, 5], start: "09:00", end: "13:00", stylist: 3, front_desk: 1 },
    { weekdays: [1, 2, 3, 4, 5], start: "13:00", end: "17:00", stylist: 5, front_desk: 1 },
    { weekdays: [0, 6], start: "09:00", end: "13:00", stylist: 5, front_desk: 1 },
    { weekdays: [0, 6], start: "13:00", end: "17:00", stylist: 5, front_desk: 0 },
  ],
  overrides: [],
};
const staff = (role: CoverageShift["role"], count: number, start: string, end: string): CoverageShift[] =>
  Array.from({ length: count }, (_, i) => ({ staffId: role + i, role, start: Date.parse(start), end: Date.parse(end) }));
const at = (time: string) => `${monday}T${time}:00Z`;

describe("staffing coverage", () => {
  it("calculates weekday and weekend requirements in staff-hours", () => {
    expect(dayCoverage(monday, "UTC", rules, false, [])).toMatchObject({ state: "Unstaffed", gaps: 10, requiredMinutes: 40 * 60 });
    expect(dayCoverage(saturday, "UTC", rules, false, [])).toMatchObject({ state: "Unstaffed", gaps: 11, requiredMinutes: 44 * 60 });
  });

  it("does not count a partial shift as coverage for an entire block", () => {
    const assigned = [...staff("stylist", 5, at("09:00"), at("17:00")), ...staff("front_desk", 1, at("09:00"), at("16:00"))];
    expect(dayCoverage(monday, "UTC", rules, false, assigned)).toMatchObject({ state: "Understaffed", gaps: 1 });
    assigned.push(...staff("front_desk", 1, at("16:00"), at("17:00")));
    expect(dayCoverage(monday, "UTC", rules, false, assigned)).toMatchObject({ state: "Fully staffed", gaps: 0 });
  });

  it("distinguishes a holiday, a reopened holiday with no required staff, and an unconfigured day", () => {
    expect(dayCoverage(monday, "UTC", rules, true, []).state).toBe("Closed");
    const reopened = { ...rules, overrides: [{ date: monday, closed: false, blocks: [{ start: "09:00", end: "17:00", stylist: 0, front_desk: 0 }] }] };
    expect(dayCoverage(monday, "UTC", reopened, true, [])).toMatchObject({ state: "Fully staffed", gaps: 0 });
    expect(dayCoverage(monday, "UTC", { templates: [], overrides: [] }, false, []).state).toBe("Unconfigured");
  });

  it("handles an overnight block crossing a daylight-saving change", () => {
    const overnight = { templates: [{ weekdays: [6], start: "22:00", end: "06:00", stylist: 1, front_desk: 0 }], overrides: [] };
    expect(dayCoverage("2026-10-31", "America/Chicago", overnight, false, []).requiredMinutes).toBe(540);
  });

  it("validates overrides and uses elapsed actual work for projections", () => {
    expect(validateStaffingRules(rules)).toEqual(rules);
    expect(validateStaffingRules({ ...rules, overrides: [{ date: "nope", closed: false, blocks: [] }] })).toBeNull();
    expect(projectedMinutes(35 * 60, 0)).toBe(35 * 60);
    expect(projectedMinutes(24 * 60, 8 * 60)).toBe(32 * 60);
  });
});
