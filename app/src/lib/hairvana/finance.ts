/** HQ finance rules: aging, payments applied oldest-first, health score, loyalty, tax and QuickBooks exports. Cents. */

export interface Invoice { id: string; number: number; total: number; paid: number; due_on: string | null; created_at: string }

const days = (a: string, b: string) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86_400_000);
export const open = (i: Invoice) => Math.max(0, i.total - i.paid);

export const BUCKETS = ["Current", "1–30 days", "31–60 days", "61–90 days", "Over 90"] as const;

/** Which aging bucket an invoice is in on a day (by days past its due date). */
export function bucketOf(dueOn: string | null, today: string): number {
  if (!dueOn) return 0;
  const late = days(today, dueOn);
  return late <= 0 ? 0 : late <= 30 ? 1 : late <= 60 ? 2 : late <= 90 ? 3 : 4;
}

/** Open balance by bucket. */
export function aging(invoices: Invoice[], today: string): number[] {
  const out = [0, 0, 0, 0, 0];
  for (const i of invoices) out[bucketOf(i.due_on, today)] += open(i);
  return out;
}

/** Applies a payment to open invoices, oldest due first; what's left stays on account. */
export function applyPayment(amount: number, invoices: Invoice[]): { applied: { id: string; cents: number; paidOff: boolean }[]; left: number } {
  let left = amount;
  const applied = [];
  const order = [...invoices].filter((i) => open(i) > 0).sort((a, b) => (a.due_on ?? a.created_at).localeCompare(b.due_on ?? b.created_at) || a.number - b.number);
  for (const i of order) {
    if (left <= 0) break;
    const cents = Math.min(left, open(i));
    applied.push({ id: i.id, cents, paidOff: cents === open(i) });
    left -= cents;
  }
  return { applied, left };
}

export interface HealthInput {
  today: string;
  lastOrderOn: string | null;
  spend90: number;
  spendPrior90: number;
  overdue: number;
  overdue60: number;
  openTickets: number;
  onHold: boolean;
  activeStaff7d: number;
}

/** 0–100 account health with the reasons behind it (higher is healthier). */
export function healthScore(h: HealthInput): { score: number; band: "good" | "watch" | "risk"; reasons: string[] } {
  let score = 100;
  const reasons: string[] = [];
  const since = h.lastOrderOn ? days(h.today, h.lastOrderOn) : null;
  if (since === null) { score -= 25; reasons.push("Hasn't ordered supplies yet"); }
  else if (since > 90) { score -= 30; reasons.push(`No order in ${since} days`); }
  else if (since > 45) { score -= 15; reasons.push(`No order in ${since} days`); }
  if (h.spendPrior90 > 0 && h.spend90 < h.spendPrior90 * 0.6) { score -= 15; reasons.push(`Spend down ${Math.round(100 - (h.spend90 / h.spendPrior90) * 100)}% from the 90 days before`); }
  if (h.overdue60 > 0) { score -= 25; reasons.push("Invoices over 60 days late"); }
  else if (h.overdue > 0) { score -= 10; reasons.push("Invoices past due"); }
  if (h.onHold) { score -= 15; reasons.push("Account on hold"); }
  if (h.openTickets >= 3) { score -= 10; reasons.push(`${h.openTickets} open help tickets`); }
  if (h.activeStaff7d === 0) { score -= 20; reasons.push("Nobody used Chairvana this week"); }
  score = Math.max(0, Math.min(100, score));
  return { score, band: score >= 75 ? "good" : score >= 50 ? "watch" : "risk", reasons };
}

export interface LoyaltyRules { on: boolean; perDollar: number; redeemPoints: number; redeemCents: number }
/** Points earned by a paid order (products only, not tax or shipping). */
export const pointsFor = (subtotal: number, r: LoyaltyRules) => (r.on ? Math.floor(subtotal / 100) * r.perDollar : 0);
/** How much credit a salon can take now, in whole redemption steps. */
export function redeemable(points: number, r: LoyaltyRules): { points: number; cents: number } {
  const steps = Math.floor(points / r.redeemPoints);
  return { points: steps * r.redeemPoints, cents: steps * r.redeemCents };
}

export interface TaxOrder { state: string; month: string; channel: string; taxable: number; exempt: number; tax: number }
/** Sales tax by state and month (taxable sales, exempt resale sales, tax collected). */
export function taxReport(rows: TaxOrder[]) {
  const m = new Map<string, { state: string; month: string; taxable: number; exempt: number; tax: number; orders: number }>();
  for (const r of rows) {
    const k = `${r.month}|${r.state}`;
    const e = m.get(k) ?? { state: r.state, month: r.month, taxable: 0, exempt: 0, tax: 0, orders: 0 };
    e.taxable += r.taxable; e.exempt += r.exempt; e.tax += r.tax; e.orders += 1;
    m.set(k, e);
  }
  return [...m.values()].sort((a, b) => b.month.localeCompare(a.month) || a.state.localeCompare(b.state));
}

const cell = (v: unknown) => { const s = String(v ?? ""); return /[",\n\r]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) ? "'" : "") + s.replace(/"/g, '""')}"` : s; };
export const csv = (rows: unknown[][]) => rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
const usd = (c: number) => (c / 100).toFixed(2);
const mdy = (iso: string) => { const [y, m, d] = iso.slice(0, 10).split("-"); return `${m}/${d}/${y}`; };

export interface QbOrder { number: number; customer: string; date: string; due: string | null; terms: string; lines: { name: string; sku: string; qty: number; rate: number; taxable: boolean }[]; shipping: number; tax: number; channel: string; memo: string }

/** QuickBooks Online invoice import (one row per line; shipping and tax as their own lines). */
export function qbInvoices(orders: QbOrder[]) {
  const rows: unknown[][] = [["InvoiceNo", "Customer", "InvoiceDate", "DueDate", "Terms", "Memo", "Item(Product/Service)", "ItemDescription", "ItemQuantity", "ItemRate", "ItemAmount", "Taxable"]];
  for (const o of orders) {
    const head = [o.number, o.customer, mdy(o.date), mdy(o.due ?? o.date), o.terms, o.memo];
    for (const l of o.lines) rows.push([...head, l.sku || l.name, l.name, l.qty, usd(l.rate), usd(l.rate * l.qty), l.taxable ? "Y" : "N"]);
    if (o.shipping) rows.push([...head, "Shipping", "Shipping", 1, usd(o.shipping), usd(o.shipping), "N"]);
    if (o.tax) rows.push([...head, "Sales Tax", "Sales tax collected", 1, usd(o.tax), usd(o.tax), "N"]);
  }
  return csv(rows);
}

/** QuickBooks Online payments import. */
export function qbPayments(rows: { number: number; customer: string; date: string; method: string; reference: string; amount: number; invoices: number[] }[]) {
  return csv([["PaymentNo", "Customer", "PaymentDate", "PaymentMethod", "ReferenceNo", "Amount", "AppliedTo"], ...rows.map((p) => [p.number, p.customer, mdy(p.date), p.method, p.reference, usd(p.amount), p.invoices.join(" ")])]);
}
