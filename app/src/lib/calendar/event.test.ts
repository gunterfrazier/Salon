import { describe, expect, it } from "vitest";
import { googleCalendarUrl, icsFile, salonAddress } from "./event";

const e = { uid: "a1@chairvana.app", start: new Date("2026-12-01T21:30:00Z"), end: new Date("2026-12-01T23:00:00Z"), title: "Color, Cut at Intensity Salon", location: "Intensity Salon, 1 Main St, Huntsville, AL", details: "Change or cancel: https://chairvana.app/app/me" };

describe("calendar event", () => {
  it("writes an .ics file in UTC with escaped text", () => {
    const f = icsFile(e, new Date("2026-11-30T00:00:00Z"));
    expect(f).toContain("DTSTART:20261201T213000Z\r\n");
    expect(f).toContain("DTEND:20261201T230000Z\r\n");
    expect(f).toContain("SUMMARY:Color\\, Cut at Intensity Salon");
    expect(f).toContain("STATUS:CONFIRMED");
    expect(f.endsWith("END:VCALENDAR\r\n")).toBe(true);
    for (const line of f.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });
  it("marks a cancelled appointment", () => {
    const f = icsFile({ ...e, cancelled: true });
    expect(f).toContain("METHOD:CANCEL");
    expect(f).toContain("STATUS:CANCELLED");
    expect(f).not.toContain("VALARM");
  });
  it("builds a Google Calendar link", () => {
    const u = new URL(googleCalendarUrl(e));
    expect(u.searchParams.get("dates")).toBe("20261201T213000Z/20261201T230000Z");
    expect(u.searchParams.get("text")).toBe(e.title);
  });
  it("joins the salon's address", () => {
    expect(salonAddress({ name: "Intensity Salon", street: "1 Main St", city: "Huntsville", state: "AL", zip: "35801" })).toBe("Intensity Salon, 1 Main St, Huntsville, AL 35801");
    expect(salonAddress({ name: "X" })).toBeNull();
  });
});
