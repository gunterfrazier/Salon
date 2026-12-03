/**
 * A daily sales journal for accounting software (QuickBooks Online's
 * "Import data → Journal entries" CSV): one balanced entry per day.
 * Cash basis: money is income the day it's received. Account names are the
 * salon's choice and must match accounts in their chart of accounts.
 */
import type { RPayment } from "./build";
import { wallParts } from "../time/zone";

export interface JournalAccounts {
  /** Where money received sits until it's deposited (cash, Venmo, Zelle, cards…). */
  received: string;
  services: string;
  fees: string;
  retail: string;
  shipping: string;
  salesTax: string;
  /** Tips collected for the team, owed to them until paid out. */
  tips: string;
  /** Gift cards and packages sold (owed in visits until redeemed). */
  giftCards: string;
}

export const DEFAULT_ACCOUNTS: JournalAccounts = {
  received: "Undeposited Funds",
  services: "Service Income",
  fees: "Cancellation Fees",
  retail: "Retail Sales",
  shipping: "Shipping Income",
  salesTax: "Sales Tax Payable",
  tips: "Tips Payable",
  giftCards: "Gift Card Liability",
};

export function cleanAccounts(raw: Record<string, unknown> | null | undefined): JournalAccounts {
  const out = { ...DEFAULT_ACCOUNTS };
  for (const k of Object.keys(out) as (keyof JournalAccounts)[]) {
    const v = String(raw?.[k] ?? "").replace(/[\r\n,"]+/g, " ").trim().slice(0, 100);
    if (v) out[k] = v;
  }
  return out;
}

const incomeAccount = (kind: string, a: JournalAccounts): string => {
  switch (kind) {
    case "retail": return a.retail;
    case "shipping": return a.shipping;
    case "sales_tax": return a.salesTax;
    case "tip": return a.tips;
    case "cancel_fee":
    case "no_show_fee": return a.fees;
    case "gift_card":
    case "package": return a.giftCards;
    default: return a.services; // service, deposit, balance
  }
};

export interface JournalLine {
  no: string;
  date: string;
  account: string;
  description: string;
  debit: number;
  credit: number;
}

/**
 * Lines, in cents. Money in debits the received account and credits income
 * (or tips/gift card liability); paid with a gift card, the debit comes off
 * the gift card liability instead of new money. Refunds go the other way.
 */
export function salesJournal(payments: RPayment[], tz: string, a: JournalAccounts = DEFAULT_ACCOUNTS): JournalLine[] {
  const days = new Map<string, Map<string, number>>(); // date → account → net debit (+) / credit (−)
  const post = (date: string, account: string, cents: number) => {
    const m = days.get(date) ?? new Map<string, number>();
    m.set(account, (m.get(account) ?? 0) + cents);
    days.set(date, m);
  };
  for (const p of payments) {
    if (p.status !== "succeeded" || !p.cents) continue;
    const date = wallParts(p.at, tz).date;
    const from = p.method === "gift_card" ? a.giftCards : a.received;
    if (p.kind === "refund") {
      const c = Math.abs(p.cents);
      post(date, a.services, c);
      post(date, from, -c);
      continue;
    }
    post(date, from, p.cents);
    post(date, incomeAccount(p.kind, a), -p.cents);
  }
  const out: JournalLine[] = [];
  for (const date of [...days.keys()].sort()) {
    const no = `CV-${date.replace(/-/g, "")}`;
    const lines = [...days.get(date)!.entries()].filter(([, v]) => v !== 0).sort((x, y) => y[1] - x[1]);
    for (const [account, v] of lines) out.push({ no, date, account, description: "Chairvana daily sales", debit: v > 0 ? v : 0, credit: v < 0 ? -v : 0 });
  }
  return out;
}

/** Table for the CSV: Journal No., Journal Date (MM/DD/YYYY), Account Name, Debits, Credits, Description. */
export function journalTable(lines: JournalLine[]): (string | number)[][] {
  const us = (d: string) => `${d.slice(5, 7)}/${d.slice(8, 10)}/${d.slice(0, 4)}`;
  return [
    ["Journal No.", "Journal Date", "Account Name", "Debits", "Credits", "Description"],
    ...lines.map((l) => [l.no, us(l.date), l.account, l.debit ? (l.debit / 100).toFixed(2) : "", l.credit ? (l.credit / 100).toFixed(2) : "", l.description]),
  ];
}
