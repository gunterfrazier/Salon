"use client";

import { useState, useTransition } from "react";
import { markVendorShipped } from "./actions";

const field = "mt-1 w-full rounded-xl border border-line bg-background px-3 py-2";

export default function VendorShipForm({ token, shipped, carrier, tracking }: { token: string; shipped: boolean; carrier: string; tracking: string }) {
  const [c, setC] = useState(carrier || "ups");
  const [t, setT] = useState(tracking);
  const [note, setNote] = useState("");
  const [done, setDone] = useState(shipped);
  const [err, setErr] = useState("");
  const [busy, start] = useTransition();
  const save = () => start(async () => {
    setErr("");
    const r = await markVendorShipped(token, { carrier: c, tracking: t, note });
    if (!r.ok) return setErr(r.error);
    setDone(true);
  });
  return (
    <section className="space-y-3 rounded-2xl border border-line bg-surface p-4 text-sm">
      <h2 className="font-semibold">{done ? "Shipped, thank you!" : "When it ships"}</h2>
      {done && <p className="text-muted">We&apos;ve told the salon. You can fix the tracking number below if needed.</p>}
      <div className="grid gap-2 sm:grid-cols-3">
        <label>Carrier<select className={field} value={c} onChange={(e) => setC(e.target.value)}><option value="ups">UPS</option><option value="fedex">FedEx</option><option value="usps">USPS</option><option value="other">Other</option></select></label>
        <label className="sm:col-span-2">Tracking number<input className={field} value={t} onChange={(e) => setT(e.target.value)} autoComplete="off" /></label>
      </div>
      <label className="block">Note for Hairvana (optional)<textarea className={field} rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      {err && <p role="alert" className="text-red-700 dark:text-red-300">{err}</p>}
      <button disabled={busy || !t.trim()} onClick={save} className="rounded-full bg-foreground px-5 py-2.5 font-semibold text-background disabled:opacity-50">{busy ? "Saving…" : done ? "Update tracking" : "Mark shipped"}</button>
    </section>
  );
}
