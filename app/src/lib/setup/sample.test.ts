import { describe, expect, it } from "vitest";
import { sampleAvailability } from "./sample";

describe("sample openings for the booking preview", () => {
  it("uses the salon's open days and hours, with a gap", () => {
    // 2026-12-01 is a Tuesday.
    const { dates, times } = sampleAvailability("2026-12-01", { tue: ["09:00", "17:00"], sat: ["09:00", "11:00"] }, 7);
    expect(dates).toEqual(["2026-12-01", "2026-12-05"]);
    expect(times["2026-12-01"]).toEqual(["09:00", "10:00", "12:00", "13:00", "14:00", "15:00"]);
    expect(times["2026-12-05"]).toEqual(["09:00", "10:00"]);
  });

  it("shows nothing for a salon with no hours", () => {
    expect(sampleAvailability("2026-12-01", {}).dates).toEqual([]);
  });
});
