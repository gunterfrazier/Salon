"use client";

import { useState, useTransition } from "react";
import { saveSupplySettings } from "../actions";

const field = "mt-1 w-full rounded-xl border border-line bg-background px-3 py-2";

export default function SupplySettingsForm({ initial }: { initial: { freeShipOver: string; flatShip: string; delivery: string; pickupAddress: string; pickupHours: string; orderEmail: string; shipFrom: Record<string, string>; boxOz: string; storeShip: string; storeFreeOver: string } }) {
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
      <fieldset className="grid gap-3 sm:grid-cols-3">
        <legend className="mb-1 font-semibold">Salon online stores (what clients pay to ship)</legend>
        <label>Client shipping ($)<input className={field} inputMode="decimal" value={v.storeShip} onChange={(e) => setV({ ...v, storeShip: e.target.value })} /></label>
        <label>Free over ($, 0 for never)<input className={field} inputMode="decimal" value={v.storeFreeOver} onChange={(e) => setV({ ...v, storeFreeOver: e.target.value })} /></label>
      </fieldset>
      <label className="block">Pickup address<input className={field} value={v.pickupAddress} onChange={(e) => setV({ ...v, pickupAddress: e.target.value })} /></label>
      <label className="block">Pickup hours<input className={field} value={v.pickupHours} onChange={(e) => setV({ ...v, pickupHours: e.target.value })} placeholder="Mon–Fri 9–5" /></label>
      <fieldset className="grid gap-2 sm:grid-cols-6">
        <legend className="mb-1 font-semibold">Ship from (on labels)</legend>
        {([["name", "Name", 6], ["line1", "Street", 4], ["line2", "Suite", 2], ["city", "City", 3], ["state", "State", 1], ["postal_code", "ZIP", 2], ["phone", "Phone", 4]] as const).map(([k, l, span]) => (
          <label key={k} className={span === 6 ? "sm:col-span-6" : span === 4 ? "sm:col-span-4" : span === 3 ? "sm:col-span-3" : span === 2 ? "sm:col-span-2" : "sm:col-span-1"}>{l}<input className={field} value={v.shipFrom[k] ?? ""} maxLength={k === "state" ? 2 : 120} onChange={(e) => setV({ ...v, shipFrom: { ...v.shipFrom, [k]: k === "state" ? e.target.value.toUpperCase() : e.target.value } })} /></label>
        ))}
        <label className="sm:col-span-2">Empty box weight (oz)<input className={field} inputMode="numeric" value={v.boxOz} onChange={(e) => setV({ ...v, boxOz: e.target.value })} /></label>
      </fieldset>
      <label className="block">Also email new orders to (optional)<input type="email" className={field} value={v.orderEmail} onChange={(e) => setV({ ...v, orderEmail: e.target.value })} /></label>
      <button disabled={busy} onClick={() => start(async () => { const r = await saveSupplySettings(v); setMsg(r.ok ? "Saved." : r.error); })} className="rounded-full bg-foreground px-5 py-2 font-semibold text-background">Save</button>
      {msg && <p role="status">{msg}</p>}
    </div>
  );
}
