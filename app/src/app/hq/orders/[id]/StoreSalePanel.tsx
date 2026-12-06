"use client";

import { useState, useTransition } from "react";
import { fmt } from "@/lib/hairvana/catalog";
import { setFreight } from "../actions";

/** A store sale: who it ships to, and how the money splits (the salon's share). */
export default function StoreSalePanel({ id, canEdit, customer, salon, money }: { id: string; canEdit: boolean; customer: { name: string; email: string; phone?: string } | null; salon: string; money: { subtotal: number; shipping: number; tax: number; wholesale: number; freight: number | null; label: number | null; payableOn: string | null; payout: string | null; refunded: boolean } }) {
  const freight = money.freight ?? money.label;
  const [f, setF] = useState(freight === null ? "" : (freight / 100).toFixed(2));
  const [msg, setMsg] = useState("");
  const [busy, start] = useTransition();
  const share = money.subtotal + money.shipping - money.wholesale - (freight ?? 0);
  return (
    <section className="space-y-2 rounded-2xl border border-violet-300 bg-surface p-3 text-sm dark:border-violet-800">
      <h2 className="font-semibold">Store sale for {salon}</h2>
      {customer && <p>Client: <strong>{customer.name}</strong> · <a className="underline" href={`mailto:${customer.email}`}>{customer.email}</a>{customer.phone ? <> · <a className="underline" href={`tel:${customer.phone}`}>{customer.phone}</a></> : null}</p>}
      <p className="text-xs text-muted">Pack with a plain slip from {salon}. No Hairvana prices in the box.</p>
      <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 tabular-nums">
        <dt>Client paid for products</dt><dd className="text-right">{fmt(money.subtotal)}</dd>
        <dt>Client paid for shipping</dt><dd className="text-right">{fmt(money.shipping)}</dd>
        <dt className="text-muted">Sales tax (kept to remit)</dt><dd className="text-right text-muted">{fmt(money.tax)}</dd>
        <dt>Less the salon&apos;s wholesale cost</dt><dd className="text-right">−{fmt(money.wholesale)}</dd>
        <dt>Less freight{money.freight === null && money.label !== null ? " (label)" : ""}</dt><dd className="text-right">{freight === null ? "not set" : `−${fmt(freight)}`}</dd>
        <dt className="font-semibold">Salon&apos;s share</dt><dd className="text-right font-semibold">{money.refunded ? "refunded" : fmt(share)}</dd>
      </dl>
      <p className="text-xs text-muted">{money.payout ? "On a statement." : money.payableOn ? `Payable ${money.payableOn}.` : "Payable 30 days after delivery."}</p>
      {canEdit && !money.payout && (
        <div className="flex items-end gap-2">
          <label className="flex-1">Actual freight ($)<input inputMode="decimal" value={f} onChange={(e) => setF(e.target.value)} className="mt-1 w-full rounded-xl border border-line bg-background px-3 py-1.5" /></label>
          <button disabled={busy} onClick={() => start(async () => { const r = await setFreight(id, f); setMsg(r.ok ? "Saved." : r.error); })} className="rounded-full border border-line px-3 py-1.5 font-semibold">Save</button>
        </div>
      )}
      {msg && <p role="status" className="text-xs text-muted">{msg}</p>}
    </section>
  );
}
