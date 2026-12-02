import { describe, expect, it } from "vitest";
import { breakMinutes, cleanBreaks, endBreak, onBreak, startBreak } from "../clock/breaks";
import { afterWrongPin, cleanKioskPin, isKioskMode, lockedFor, weakPin } from "./device";

describe("kiosk devices", () => {
  const now = new Date("2026-12-01T15:00:00Z");
  it("checks PINs and modes", () => {
    expect(cleanKioskPin(" 4821 ")).toBe("4821");
    expect(cleanKioskPin("12a4")).toBeNull();
    expect(cleanKioskPin("1234567")).toBeNull();
    expect(weakPin("1111")).toBe(true);
    expect(weakPin("1234")).toBe(true);
    expect(weakPin("4321")).toBe(true);
    expect(weakPin("4821")).toBe(false);
    expect(isKioskMode("staff_clock")).toBe(true);
    expect(isKioskMode("admin")).toBe(false);
  });
  it("locks the tablet after five wrong PINs, longer each time", () => {
    expect(afterWrongPin(0, now)).toEqual({ failed: 1, lockedUntil: null });
    const first = afterWrongPin(4, now);
    expect(first.failed).toBe(5);
    expect(lockedFor(first.lockedUntil, now)).toBe(5);
    expect(afterWrongPin(5, now).lockedUntil).toBeNull();
    expect(lockedFor(afterWrongPin(9, now).lockedUntil, now)).toBe(10);
    expect(lockedFor(afterWrongPin(99, now).lockedUntil, now)).toBe(60);
    expect(lockedFor("2026-12-01T14:00:00Z", now)).toBe(0);
  });
});

describe("breaks", () => {
  const at = (m: number) => new Date(Date.parse("2026-12-01T15:00:00Z") + m * 60000);
  it("starts and ends one break at a time", () => {
    const a = startBreak([], at(0));
    expect(a.ok && onBreak(a.breaks)).toBe(true);
    expect(a.ok && startBreak(a.breaks, at(1)).ok).toBe(false);
    const b = a.ok ? endBreak(a.breaks, at(30)) : null;
    expect(b?.ok && breakMinutes(b.breaks, null)).toBe(30);
    expect(endBreak([], at(5)).ok).toBe(false);
  });
  it("counts an open break up to clock-out and ignores junk", () => {
    expect(breakMinutes([{ start: at(0).toISOString(), end: null }], at(15).toISOString())).toBe(15);
    expect(breakMinutes([{ start: at(0).toISOString(), end: null }], null)).toBe(0);
    expect(cleanBreaks([{ start: "nope" }, { start: at(0).toISOString(), end: 4 }, null])).toEqual([{ start: at(0).toISOString(), end: null }]);
  });
});
