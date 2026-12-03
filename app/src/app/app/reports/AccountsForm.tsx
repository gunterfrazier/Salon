"use client";

import { useState, useTransition } from "react";
import type { JournalAccounts } from "@/lib/reports/journal";
import { saveAccounts } from "./accounting-actions";

const FIELDS: { key: keyof JournalAccounts; label: string }[] = [
  { key: "received", label: "Money received (before it's deposited)" },
  { key: "services", label: "Service income" },
  { key: "fees", label: "Cancellation and no-show fees" },
  { key: "retail", label: "Retail sales" },
  { key: "shipping", label: "Shipping income" },
  { key: "salesTax", label: "Sales tax payable" },
  { key: "tips", label: "Tips owed to the team" },
  { key: "giftCards", label: "Gift cards and packages sold" },
];

/** Account names for the QuickBooks journal export. */
export default function AccountsForm({ initial }: { initial: JournalAccounts }) {
  const [a, setA] = useState(initial);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <details className="mx-auto max-w-5xl px-4 pb-6">
      <summary className="cursor-pointer text-sm font-semibold">QuickBooks account names</summary>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {FIELDS.map((f) => (
          <label key={f.key} className="text-sm">
            {f.label}
            <input value={a[f.key]} onChange={(e) => setA({ ...a, [f.key]: e.target.value })} maxLength={100} className="mt-1 w-full rounded-lg border border-line bg-background px-3 py-2 text-base" />
          </label>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted">Use top-level accounts (QuickBooks won&apos;t import journal lines to sub-accounts). Ask your bookkeeper if you&apos;re not sure which to use.</p>
      {msg && <p role="status" className="mt-2 text-sm font-semibold">{msg}</p>}
      <button disabled={pending} onClick={() => start(async () => { const r = await saveAccounts(a); setMsg(r.ok ? "Saved." : r.error); })} className="mt-2 rounded-lg bg-foreground px-4 py-2 text-sm font-semibold text-background disabled:opacity-60">Save account names</button>
    </details>
  );
}
