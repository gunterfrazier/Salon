import { describe, expect, it } from "vitest";
import { cleanAccounts, journalTable, salesJournal } from "./journal";

const at = (iso: string) => new Date(iso);
const tz = "America/Chicago";

describe("sales journal", () => {
  const payments = [
    { kind: "service", method: "cash", cents: 8000, at: at("2026-12-01T16:00:00Z"), status: "succeeded" },
    { kind: "tip", method: "cash", cents: 1500, at: at("2026-12-01T16:00:00Z"), status: "succeeded" },
    { kind: "retail", method: "zelle", cents: 2400, at: at("2026-12-01T17:00:00Z"), status: "succeeded" },
    { kind: "service", method: "gift_card", cents: 5000, at: at("2026-12-01T18:00:00Z"), status: "succeeded" },
    { kind: "no_show_fee", method: "venmo_direct", cents: 2500, at: at("2026-12-02T15:00:00Z"), status: "succeeded" },
    { kind: "service", method: "cash", cents: 9999, at: at("2026-12-02T15:00:00Z"), status: "failed" },
  ];
  const lines = salesJournal(payments, tz);

  it("balances every day", () => {
    for (const no of new Set(lines.map((l) => l.no))) {
      const day = lines.filter((l) => l.no === no);
      expect(day.reduce((n, l) => n + l.debit, 0)).toBe(day.reduce((n, l) => n + l.credit, 0));
    }
  });

  it("posts money in, income, tips owed and gift card redemptions", () => {
    const d1 = lines.filter((l) => l.date === "2026-12-01");
    const get = (a: string) => d1.find((l) => l.account === a)!;
    expect(get("Undeposited Funds").debit).toBe(8000 + 1500 + 2400);
    expect(get("Service Income").credit).toBe(8000 + 5000);
    expect(get("Tips Payable").credit).toBe(1500);
    expect(get("Retail Sales").credit).toBe(2400);
    expect(get("Gift Card Liability").debit).toBe(5000);
    expect(lines.find((l) => l.date === "2026-12-02" && l.account === "Cancellation Fees")!.credit).toBe(2500);
    expect(lines.some((l) => l.debit === 9999 || l.credit === 9999)).toBe(false);
  });

  it("uses the salon's account names and QuickBooks' date format", () => {
    const t = journalTable(salesJournal(payments.slice(0, 1), tz, cleanAccounts({ services: "Hair Services" })));
    expect(t[0]).toEqual(["Journal No.", "Journal Date", "Account Name", "Debits", "Credits", "Description"]);
    expect(t.slice(1).map((r) => r[2])).toEqual(["Undeposited Funds", "Hair Services"]);
    expect(t[1][1]).toBe("12/01/2026");
  });

  it("refunds go the other way", () => {
    const r = salesJournal([{ kind: "refund", method: "cash", cents: -3000, at: at("2026-12-03T16:00:00Z"), status: "succeeded" }], tz);
    expect(r.find((l) => l.account === "Service Income")!.debit).toBe(3000);
    expect(r.find((l) => l.account === "Undeposited Funds")!.credit).toBe(3000);
  });
});
