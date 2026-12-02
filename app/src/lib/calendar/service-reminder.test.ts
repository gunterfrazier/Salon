import { describe, expect, it } from "vitest";
import { readReminder, reminderMinutes, secondsUntil } from "./service-reminder";

describe("staff-set processing reminders", () => {
  it("keeps the original timer's deadline and uses a check reminder", () => {
    expect(readReminder("1780000000000")).toEqual({ deadline: 1780000000000, action: "check" });
    const rinse = { deadline: 1780000000000, action: "rinse" };
    expect(readReminder(JSON.stringify(rinse))).toEqual(rinse);
  });

  it("ignores unreadable or invalid stored reminders", () => {
    for (const value of [null, "", "no", "0", "-50", '"1000"', '{"deadline":1000,"action":"other"}', '{"deadline":2.5,"action":"check"}']) {
      expect(readReminder(value)).toBeNull();
    }
  });

  it("requires a staff-entered whole number from 1 to 180", () => {
    for (const value of ["", "0", "1.5", "-1", "181", "1e2"]) expect(reminderMinutes(value)).toBeNull();
    expect(reminderMinutes("1")).toBe(1);
    expect(reminderMinutes("180")).toBe(180);
  });

  it("calculates from the absolute deadline and never goes below zero", () => {
    expect(secondsUntil(10_000, 9001)).toBe(1);
    expect(secondsUntil(10_000, 10_000)).toBe(0);
    expect(secondsUntil(10_000, 70_000)).toBe(0);
  });
});
