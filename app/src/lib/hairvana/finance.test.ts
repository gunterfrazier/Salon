import { describe, expect, it } from "vitest";
import { aging, applyPayment, bucketOf, csv, healthScore, pointsFor, qbInvoices, redeemable, taxReport } from "./finance";

const inv = (id: string, total: number, paid: number, due: string | null, n = 1) => ({ id, number: n, total, paid, due_on: due, created_at: "2026-10-01T00:00:00Z" });

describe("HQ finance", () => {
  it("ages open invoices by days late", () => {
    expect(bucketOf("2026-12-10", "2026-12-06")).toBe(0);
    expect(bucketOf("2026-11-20", "2026-12-06")).toBe(1);
    expect(bucketOf("2026-08-01", "2026-12-06")).toBe(4);
    expect(aging([inv("a", 10000, 2500, "2026-11-20"), inv("b", 5000, 0, "2026-12-30")], "2026-12-06")).toEqual([5000, 7500, 0, 0, 0]);
  });

  it("applies payments oldest due first and keeps the rest on account", () => {
    const r = applyPayment(9000, [inv("new", 5000, 0, "2026-12-20", 2), inv("old", 6000, 1000, "2026-11-01", 1)]);
    expect(r.applied).toEqual([{ id: "old", cents: 5000, paidOff: true }, { id: "new", cents: 4000, paidOff: false }]);
    expect(applyPayment(20000, [inv("x", 5000, 0, null)]).left).toBe(15000);
  });

  it("scores account health with reasons", () => {
    const good = healthScore({ today: "2026-12-06", lastOrderOn: "2026-11-30", spend90: 50000, spendPrior90: 45000, overdue: 0, overdue60: 0, openTickets: 0, onHold: false, activeStaff7d: 4 });
    expect(good).toEqual({ score: 100, band: "good", reasons: [] });
    const bad = healthScore({ today: "2026-12-06", lastOrderOn: "2026-07-01", spend90: 0, spendPrior90: 30000, overdue: 9000, overdue60: 9000, openTickets: 0, onHold: true, activeStaff7d: 0 });
    expect(bad.band).toBe("risk");
    expect(bad.reasons[0]).toMatch(/No order in 158 days/);
  });

  it("earns and redeems loyalty points", () => {
    const r = { on: true, perDollar: 2, redeemPoints: 500, redeemCents: 1000 };
    expect(pointsFor(12399, r)).toBe(246);
    expect(pointsFor(12399, { ...r, on: false })).toBe(0);
    expect(redeemable(1240, r)).toEqual({ points: 1000, cents: 2000 });
  });

  it("totals tax by state and month and writes safe QuickBooks CSV", () => {
    const t = taxReport([{ state: "AL", month: "2026-11", channel: "supply", taxable: 1000, exempt: 0, tax: 90 }, { state: "AL", month: "2026-11", channel: "store", taxable: 2000, exempt: 500, tax: 180 }]);
    expect(t).toEqual([{ state: "AL", month: "2026-11", taxable: 3000, exempt: 500, tax: 270, orders: 2 }]);
    expect(csv([["=cmd", 'a "b"', "x,y"]])).toBe(`"'=cmd","a ""b""","x,y"\r\n`);
    const q = qbInvoices([{ number: 50001, customer: "Intensity Salon", date: "2026-11-03T10:00:00Z", due: "2026-12-03", terms: "Net 30", memo: "", channel: "supply", lines: [{ name: "Shampoo", sku: "HV-1", qty: 2, rate: 1400, taxable: true }], shipping: 795, tax: 252 }]);
    expect(q.split("\r\n")[1]).toBe("50001,Intensity Salon,11/03/2026,12/03/2026,Net 30,,HV-1,Shampoo,2,14.00,28.00,Y");
    expect(q.split("\r\n")).toHaveLength(5);
  });
});
