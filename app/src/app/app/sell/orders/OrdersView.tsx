"use client";

import { useState, useTransition } from "react";
import { money } from "@/lib/format";
import type { StaffOrder } from "@/lib/store/server";
import { cancelOrder, completePickup, markReady, markShipped } from "./actions";

/** `created`/`expires` are rendered times (shown in the viewer's zone). */
type Order = StaffOrder & { created: React.ReactNode; expires: React.ReactNode };
const btn = "rounded-lg border border-line px-3 py-2 text-sm font-semibold hover:bg-background disabled:opacity-60";
const primary = "rounded-lg bg-foreground px-3 py-2 text-sm font-semibold text-background disabled:opacity-60";
const STATUS: Record<StaffOrder["status"], string> = { reserved: "New", ready: "Ready for pickup", picked_up: "Picked up", shipped: "Shipped", cancelled: "Cancelled" };

export default function OrdersView({ open, closed, methods }: { open: Order[]; closed: Order[]; methods: { key: string; label: string }[] }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [paying, setPaying] = useState<string | null>(null);
  const [method, setMethod] = useState(methods[0]?.key ?? "cash");
  const [ref, setRef] = useState("");
  const [tracking, setTracking] = useState<Record<string, string>>({});
  const run = (f: () => Promise<{ ok: boolean; error?: string; message?: string }>) => start(async () => {
    const r = await f();
    setMsg(r.ok ? (r.message ?? "Done.") : (r.error ?? "Something went wrong."));
    if (r.ok) setPaying(null);
  });

  return (
    <div className="space-y-6">
      <section aria-labelledby="open-h" className="space-y-3">
        <h2 id="open-h" className="text-lg font-semibold">Open orders ({open.length})</h2>
        {open.length === 0 && <p className="rounded-xl border border-line bg-surface p-4 text-sm text-muted">No online orders waiting.</p>}
        {open.map((o) => (
          <article key={o.id} className="space-y-2 rounded-2xl border border-line bg-surface p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-semibold">{o.name} · <span className="font-mono">{o.code}</span></h3>
              <span className="text-sm font-semibold">{o.fulfillment === "pickup" ? "Pickup" : "Shipping"} · {o.expired ? "Hold expired" : o.fulfillment === "shipping" && o.payment === "paid" ? "Ready to ship" : STATUS[o.status]}</span>
            </div>
            <p className="text-sm text-muted">{[o.phone, o.email].filter(Boolean).join(" · ")} · ordered {o.created}{o.payment === "at_pickup" && ` · held until ${o.expires}`}</p>
            <ul className="text-sm">
              {o.lines.map((l, i) => <li key={i}>{l.qty} × {l.name} <span className="text-muted">({money(l.priceCents)})</span></li>)}
            </ul>
            <p className="font-semibold">Total {money(o.totalCents)}{o.shippingCents > 0 && ` · Shipping ${money(o.shippingCents)}`}{o.taxCents > 0 && ` · Tax ${money(o.taxCents)}`}</p>
            {o.payment === "awaiting" && <p className="text-sm text-muted">Waiting for online payment.</p>}
            {o.payment === "refund_review" && <p className="text-sm font-semibold">Refund recorded in Stripe ({money(o.refundedCents)}). Review the order before restocking or handing over products.</p>}
            {o.payment === "paid" && <p className="text-sm font-semibold">Paid online</p>}
            {o.fulfillment === "shipping" && o.payment === "paid" && o.address && <>
              <address className="text-sm not-italic">
                {o.address.line1}{o.address.line2 && `, ${o.address.line2}`}<br />
                {o.address.city}, {o.address.state} {o.address.postal_code}
              </address>
              <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); run(() => markShipped(o.id, tracking[o.id] ?? "")); }}>
                <label className="text-sm"><span className="block">Tracking number (optional)</span>
                  <input className="rounded-lg border border-line bg-background px-3 py-2" maxLength={120} value={tracking[o.id] ?? ""}
                    onChange={(e) => setTracking({ ...tracking, [o.id]: e.target.value })} />
                </label>
                <button className={primary} disabled={pending}>Mark shipped</button>
              </form>
            </>}
            {o.fulfillment === "pickup" && (o.payment === "paid" || o.payment === "at_pickup") && (
              paying === o.id ? (
              <form onSubmit={(e) => { e.preventDefault(); run(() => completePickup(o.id, method, ref)); }} className="flex flex-wrap items-end gap-2">
                <label className="text-sm">
                  <span className="block font-semibold">Paid with</span>
                  <select value={method} onChange={(e) => setMethod(e.target.value)} className="rounded-lg border border-line bg-background px-3 py-2">
                    {methods.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
                  </select>
                </label>
                <label className="text-sm">
                  <span className="block font-semibold">Reference (optional)</span>
                  <input value={ref} onChange={(e) => setRef(e.target.value)} maxLength={120} className="rounded-lg border border-line bg-background px-3 py-2" />
                </label>
                <button disabled={pending} className={primary}>Record payment</button>
                <button type="button" onClick={() => setPaying(null)} className={btn}>Back</button>
              </form>
            ) : (
              <div className="flex flex-wrap gap-2">
                {o.status === "reserved" && !o.expired && <button disabled={pending} onClick={() => run(() => markReady(o.id))} className={btn}>Mark ready</button>}
                {o.payment === "paid" && <button disabled={pending} onClick={() => run(() => completePickup(o.id, "", ""))} className={primary}>Mark picked up</button>}
                {o.payment === "at_pickup" && !o.expired && <button disabled={pending} onClick={() => { setPaying(o.id); setRef(""); }} className={primary}>Picked up &amp; paid</button>}
                {o.payment === "at_pickup" && <button disabled={pending} onClick={() => { if (confirm(`Cancel order ${o.code}? The items go back on the shelf.`)) run(() => cancelOrder(o.id)); }} className="text-sm underline">Cancel order</button>}
              </div>
              )
            )}
          </article>
        ))}
      </section>
      {closed.length > 0 && (
        <section aria-labelledby="closed-h" className="space-y-2">
          <h2 id="closed-h" className="text-lg font-semibold">Recently closed</h2>
          <ul className="divide-y divide-line rounded-2xl border border-line bg-surface text-sm">
            {closed.map((o) => <li key={o.id} className="flex flex-wrap justify-between gap-2 px-4 py-2"><span>{o.name} · <span className="font-mono">{o.code}</span></span><span className="text-muted">{o.payment === "refund_review" ? "Refund review" : STATUS[o.status]} · {money(o.totalCents)}{o.tracking && ` · ${o.tracking}`}</span></li>)}
          </ul>
        </section>
      )}
      {msg && <p role="status" className="text-sm font-semibold">{msg}</p>}
    </div>
  );
}
