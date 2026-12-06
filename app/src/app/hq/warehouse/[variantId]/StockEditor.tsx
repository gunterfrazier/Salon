"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveReorder, setLot } from "../actions";

type L = { id: string | null; lot: string; expires: string; bin: string; qty: string };
const cell = "w-full rounded-lg border border-line bg-background px-2 py-1.5 text-sm";

export default function StockEditor({ variantId, canEdit, reorder, lots, today }: { variantId: string; canEdit: boolean; reorder: { point: string; qty: string; bin: string }; lots: L[]; today: string }) {
  const router = useRouter();
  const [r, setR] = useState(reorder);
  const [rows, setRows] = useState<L[]>(lots);
  const [reason, setReason] = useState<"count" | "adjust" | "damage">("count");
  const [msg, setMsg] = useState("");
  const [busy, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, ok: string) => start(async () => { const x = await fn(); setMsg(x.ok ? ok : x.error ?? "Something went wrong."); if (x.ok) router.refresh(); });
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
      <section className="space-y-2 rounded-2xl border border-line bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Lots on the shelf</h2>
          {canEdit && <label className="text-sm">Changes are a <select value={reason} onChange={(e) => setReason(e.target.value as typeof reason)} className="rounded-lg border border-line bg-background px-2 py-1"><option value="count">count</option><option value="adjust">correction</option><option value="damage">damage / write-off</option></select></label>}
        </div>
        <div className="space-y-2">
          {rows.map((l, i) => (
            <fieldset key={l.id ?? `new${i}`} disabled={!canEdit} className="grid grid-cols-2 items-end gap-2 sm:grid-cols-5">
              <label className="text-xs">Lot<input className={cell} value={l.lot} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, lot: e.target.value } : x)))} /></label>
              <label className="text-xs">Expires<input type="date" className={`${cell} ${l.expires && l.expires < today ? "border-red-600" : ""}`} value={l.expires} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, expires: e.target.value } : x)))} /></label>
              <label className="text-xs">Bin<input className={cell} value={l.bin} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, bin: e.target.value } : x)))} /></label>
              <label className="text-xs">On shelf<input inputMode="numeric" className={cell} value={l.qty} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))} /></label>
              {canEdit && <button disabled={busy} onClick={() => run(() => setLot(variantId, l.id, { ...l, reason, note: "" }), "Saved.")} className="rounded-full border border-line px-3 py-1.5 text-sm font-semibold">Save</button>}
            </fieldset>
          ))}
          {!rows.length && <p className="text-sm text-muted">No stock. Receive a purchase order, or add stock found in a count.</p>}
        </div>
        {canEdit && <button onClick={() => setRows([...rows, { id: null, lot: "", expires: "", bin: r.bin, qty: "" }])} className="rounded-full border border-line px-3 py-1.5 text-sm font-semibold">Add stock found in a count</button>}
      </section>
      <section className="space-y-2 rounded-2xl border border-line bg-surface p-4 text-sm">
        <h2 className="font-semibold">Reordering</h2>
        <fieldset disabled={!canEdit} className="space-y-2">
          <label className="block">Reorder when available is at or under<input inputMode="numeric" className={cell} value={r.point} onChange={(e) => setR({ ...r, point: e.target.value })} /></label>
          <label className="block">Usually order<input inputMode="numeric" className={cell} value={r.qty} onChange={(e) => setR({ ...r, qty: e.target.value })} /></label>
          <label className="block">Home bin<input className={cell} value={r.bin} onChange={(e) => setR({ ...r, bin: e.target.value })} placeholder="A-03-2" /></label>
        </fieldset>
        {canEdit && <button disabled={busy} onClick={() => run(() => saveReorder(variantId, r), "Saved.")} className="rounded-full bg-foreground px-4 py-1.5 font-semibold text-background">Save</button>}
      </section>
      {msg && <p role="status" className="text-sm lg:col-span-2">{msg}</p>}
    </div>
  );
}
