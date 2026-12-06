"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { adjustPoints, saveLoyalty } from "../actions";

const field = "mt-1 w-full rounded-xl border border-line bg-background px-3 py-2";

export default function LoyaltyForm({ initial, salons }: { initial: { on: boolean; perDollar: number; redeemPoints: number; redeemDollars: string }; salons: { id: string; name: string; points: number }[] }) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [adj, setAdj] = useState({ id: salons[0]?.id ?? "", points: "", reason: "" });
  const [msg, setMsg] = useState("");
  const [busy, start] = useTransition();
  const run = (f: () => Promise<{ ok: true; note?: string } | { ok: false; error: string }>) => start(async () => { const r = await f(); setMsg(r.ok ? r.note ?? "Saved." : r.error); if (r.ok) router.refresh(); });
  return (
    <div className="space-y-4 text-sm">
      <section className="space-y-3 rounded-2xl border border-line bg-surface p-4">
        <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={v.on} onChange={(e) => setV({ ...v, on: e.target.checked })} />Salons earn points on supply orders</label>
        <div className="grid gap-2 sm:grid-cols-3">
          <label>Points per $1 of products<input type="number" min={0} max={100} className={field} value={v.perDollar} onChange={(e) => setV({ ...v, perDollar: Number(e.target.value) })} /></label>
          <label>Points to redeem<input type="number" min={1} className={field} value={v.redeemPoints} onChange={(e) => setV({ ...v, redeemPoints: Number(e.target.value) })} /></label>
          <label>…for credit of ($)<input inputMode="decimal" className={field} value={v.redeemDollars} onChange={(e) => setV({ ...v, redeemDollars: e.target.value })} /></label>
        </div>
        <p className="text-xs text-muted">Points are earned once an order is paid (products only, not tax or shipping), taken back if it&apos;s refunded, and turned into supply credit by the salon from their Supply account. That works out to {v.perDollar && v.redeemPoints ? `${((Number(v.redeemDollars) / v.redeemPoints) * v.perDollar * 100).toFixed(1)}% back` : "nothing back"}.</p>
        <button disabled={busy} onClick={() => run(() => saveLoyalty(v))} className="rounded-full bg-foreground px-5 py-2 font-semibold text-background">Save</button>
      </section>
      <section className="space-y-2 rounded-2xl border border-line bg-surface p-4">
        <h2 className="font-semibold">Points by salon</h2>
        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-40 flex-1">Salon<select className={field} value={adj.id} onChange={(e) => setAdj({ ...adj, id: e.target.value })}>{salons.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label className="w-28">Points (±)<input type="number" className={field} value={adj.points} onChange={(e) => setAdj({ ...adj, points: e.target.value })} /></label>
          <label className="min-w-40 flex-1">Reason<input className={field} value={adj.reason} onChange={(e) => setAdj({ ...adj, reason: e.target.value })} placeholder="e.g. Launch bonus" /></label>
          <button disabled={busy} onClick={() => run(() => adjustPoints(adj.id, Number(adj.points), adj.reason))} className="rounded-full border border-line px-4 py-2 font-semibold">Save</button>
        </div>
        <ul className="divide-y divide-line">{salons.filter((s) => s.points).slice(0, 50).map((s) => <li key={s.id} className="flex justify-between py-1.5"><span>{s.name}</span><span className="tabular-nums">{s.points.toLocaleString()}</span></li>)}</ul>
      </section>
      {msg && <p role="status">{msg}</p>}
    </div>
  );
}
