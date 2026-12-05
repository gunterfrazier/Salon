"use client";

import { useState, useTransition } from "react";
import { saveSupplySettings } from "../actions";

const field = "mt-1 w-full rounded-xl border border-line bg-background px-3 py-2";

export default function SupplySettingsForm({ initial }: { initial: { freeShipOver: string; flatShip: string; delivery: string; pickupAddress: string; pickupHours: string; orderEmail: string } }) {
  const [v, setV] = useState(initial);
  const [msg, setMsg] = useState("");
  const [busy, start] = useTransition();
  return (
    <div className="space-y-3 rounded-2xl border border-line bg-surface p-4 text-sm">
      <div className="grid gap-3 sm:grid-cols-3">
        <label>Flat shipping ($)<input className={field} inputMode="decimal" value={v.flatShip} onChange={(e) => setV({ ...v, flatShip: e.target.value })} /></label>
        <label>Free shipping over ($)<input className={field} inputMode="decimal" value={v.freeShipOver} onChange={(e) => setV({ ...v, freeShipOver: e.target.value })} /></label>
        <label>Local delivery fee ($)<input className={field} inputMode="decimal" value={v.delivery} onChange={(e) => setV({ ...v, delivery: e.target.value })} /></label>
      </div>
      <label className="block">Pickup address<input className={field} value={v.pickupAddress} onChange={(e) => setV({ ...v, pickupAddress: e.target.value })} /></label>
      <label className="block">Pickup hours<input className={field} value={v.pickupHours} onChange={(e) => setV({ ...v, pickupHours: e.target.value })} placeholder="Mon–Fri 9–5" /></label>
      <label className="block">Also email new orders to (optional)<input type="email" className={field} value={v.orderEmail} onChange={(e) => setV({ ...v, orderEmail: e.target.value })} /></label>
      <button disabled={busy} onClick={() => start(async () => { const r = await saveSupplySettings(v); setMsg(r.ok ? "Saved." : r.error); })} className="rounded-full bg-foreground px-5 py-2 font-semibold text-background">Save</button>
      {msg && <p role="status">{msg}</p>}
    </div>
  );
}
