"use client";

import { useState, useTransition } from "react";
import { saveSalonPricing } from "@/app/hq/catalog/actions";

/** A salon's price tier and its own special prices by SKU. */
export default function SalonPricing({ businessId, tiers, tierId, prices, canEdit }: { businessId: string; tiers: { id: string; name: string; pct: number; isDefault: boolean }[]; tierId: string; prices: { sku: string; price: string; name: string }[]; canEdit: boolean }) {
  const [tier, setTier] = useState(tierId);
  const [rows, setRows] = useState(prices);
  const [msg, setMsg] = useState("");
  const [busy, start] = useTransition();
  return (
    <section className="space-y-2 rounded-2xl border border-line bg-surface p-4 text-sm">
      <h2 className="font-semibold">Supply pricing</h2>
      <label className="block max-w-xs">Price tier
        <select disabled={!canEdit} className="mt-1 w-full rounded-xl border border-line bg-background px-3 py-2" value={tier} onChange={(e) => setTier(e.target.value)}>
          <option value="">Default{tiers.find((t) => t.isDefault) ? ` (${tiers.find((t) => t.isDefault)!.name})` : ""}</option>
          {tiers.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.pct}% off</option>)}
        </select>
      </label>
      <p className="text-xs text-muted">Special prices replace the tier price for one size.</p>
      {rows.map((r, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2">
          <input disabled={!canEdit} aria-label="SKU" placeholder="SKU" value={r.sku} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, sku: e.target.value } : x)))} className="w-36 rounded-xl border border-line bg-background px-3 py-1.5 font-mono text-xs" />
          <input disabled={!canEdit} aria-label="Price" placeholder="$" inputMode="decimal" value={r.price} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} className="w-24 rounded-xl border border-line bg-background px-3 py-1.5" />
          <span className="text-xs text-muted">{r.name}</span>
          {canEdit && <button className="text-xs underline" onClick={() => setRows(rows.filter((_, j) => j !== i))}>Remove</button>}
        </div>
      ))}
      {canEdit && (
        <div className="flex flex-wrap gap-2">
          <button className="rounded-full border border-line px-3 py-1.5 font-semibold" onClick={() => setRows([...rows, { sku: "", price: "", name: "" }])}>Add a special price</button>
          <button disabled={busy} className="rounded-full bg-foreground px-4 py-1.5 font-semibold text-background" onClick={() => start(async () => { const r = await saveSalonPricing(businessId, tier, rows); setMsg(r.ok ? "Saved." : r.error); })}>Save pricing</button>
        </div>
      )}
      {msg && <p role="status">{msg}</p>}
    </section>
  );
}
