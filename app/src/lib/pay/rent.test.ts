import { describe, expect, it } from "vitest";
import { cleanRentSettings, dueDates, nextDueOnOrAfter, reminderToday, rentStatus, type RentPlan } from "./rent";

const weekly: RentPlan = { cents: 20000, period: "week", dueDay: 5, since: "2026-11-02" }; // Fridays
const monthly: RentPlan = { cents: 80000, period: "month", dueDay: 1, since: "2026-10-15" };
const on = cleanRentSettings({ on: true, daysBefore: 2, pastDueEvery: 3 });

describe("rent due dates", () => {
  it("weekly on a weekday, monthly on a day of the month", () => {
    expect(nextDueOnOrAfter(weekly, "2026-11-28")).toBe("2026-12-04"); // Sat → next Fri
    expect(nextDueOnOrAfter(weekly, "2026-12-04")).toBe("2026-12-04");
    expect(nextDueOnOrAfter(monthly, "2026-12-02")).toBe("2027-01-01");
    expect(dueDates(monthly, "2026-12-31")).toEqual(["2026-11-01", "2026-12-01"]);
  });
});

describe("balance", () => {
  it("charges each due date since they started, minus payments", () => {
    // Fridays Nov 6, 13, 20, 27 = $800; paid $600.
    const s = rentStatus(weekly, 60000, "2026-11-28");
    expect(s.charged).toBe(80000);
    expect(s.balance).toBe(20000);
    expect(s.lastDue).toBe("2026-11-27");
    expect(s.daysLate).toBe(1);
  });
  it("paid up or ahead is not late", () => {
    expect(rentStatus(weekly, 100000, "2026-11-28")).toMatchObject({ balance: -20000, daysLate: 0 });
  });
});

describe("reminders", () => {
  it("heads-up a set number of days before", () => {
    const s = rentStatus(weekly, 80000, "2026-12-02");
    expect(reminderToday(weekly, on, s, "2026-12-02")).toEqual({ kind: "upcoming", due: "2026-12-04", cents: 20000 });
    expect(reminderToday(weekly, on, rentStatus(weekly, 80000, "2026-12-01"), "2026-12-01")).toBeNull();
  });
  it("past due: the day after, then every few days", () => {
    const at = (today: string) => reminderToday(weekly, on, rentStatus(weekly, 60000, today), today);
    expect(at("2026-11-28")).toMatchObject({ kind: "pastDue", daysLate: 1 });
    expect(at("2026-11-29")).toBeNull();
    expect(at("2026-12-01")).toMatchObject({ kind: "pastDue", daysLate: 4 });
  });
  it("off means off", () => {
    expect(reminderToday(weekly, cleanRentSettings({}), rentStatus(weekly, 0, "2026-11-28"), "2026-11-28")).toBeNull();
  });
});
