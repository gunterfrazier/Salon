"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { fmt, money } from "@/lib/hairvana/catalog";
import { cancelPo, receivePo, savePo, sendPo } from "../../actions";

type Line = { id: string | null; sku: string; name: string; qty: string; cost: string; received: number; bin: string };
const cell = "w-full rounded-lg border border-line bg-background px-2 py-1.5 text-sm";

export default function PoEditor(p: { id: string; status: string; canEdit: boolean; canReceive: boolean; expected: string; note: string; lines: Line[] }) {
  const router = useRouter();
  const [lines, setLines] = useState<Line[]>(p.lines);
  const [expected, setExpected] = useState(p.expected);
  const [note, setNote] = useState(p.note);
  const [rec, setRec] = useState<Record<string, { qty: string; lot: string; expires: string; bin: string }>>(() => Object.fromEntries(p.lines.map((l) => [l.id!, { qty: String(Math.max(0, Number(l.qty) - l.received)), lot: "", expires: "", bin: l.bin }])));
  const [receiptBaseline] = useState(() => Object.fromEntries(p.lines.map(l => [l.id!, l.received])));
  const [msg, setMsg] = useState("");
  const [busy, start] = useTransition();
  const draft = p.status === "draft" && p.canEdit;
  const total = lines.reduce((a, l) => { const c = money(l.cost); return a + (typeof c === "number" ? c : 0) * (Number(l.qty) || 0); }, 0);
  const run = (fn: () => Promise<{ ok: boolean; error?: string; note?: string }>, ok: string) => start(async () => { const r = await fn(); setMsg(r.ok ? r.note ?? ok : r.error ?? "Something went wrong."); if (r.ok) router.refresh(); });
  return (
    <div className="space-y-4">
      <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
        <table className="w-full min-w-[36rem] text-sm">
          <thead className="text-left text-xs text-muted"><tr className="border-b border-line"><th className="p-2 font-medium">SKU</th><th className="p-2 font-medium">Item</th><th className="p-2 text-right font-medium">Qty</th><th className="p-2 text-right font-medium">Cost each</th><th className="p-2 text-right font-medium">Received</th><th className="p-2 text-right font-medium">Line</th>{draft && <th />}</tr></thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={l.id ?? `n${i}`} className="border-b border-line last:border-0">
                <td className="p-2">{draft ? <input aria-label="SKU" className={`${cell} font-mono`} value={l.sku} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, sku: e.target.value } : x)))} /> : <span className="font-mono">{l.sku}</span>}</td>
                <td className="p-2">{l.name || <span className="text-muted">Saved with the SKU</span>}</td>
                <td className="p-2 text-right">{draft ? <input aria-label="Quantity" inputMode="numeric" className={`${cell} w-20 text-right`} value={l.qty} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))} /> : l.qty}</td>
                <td className="p-2 text-right">{draft ? <input aria-label="Cost" inputMode="decimal" className={`${cell} w-24 text-right`} value={l.cost} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, cost: e.target.value } : x)))} /> : `$${l.cost}`}</td>
                <td className="p-2 text-right tabular-nums">{l.received}</td>
                <td className="p-2 text-right tabular-nums">{(() => { const c = money(l.cost); return typeof c === "number" ? fmt(c * (Number(l.qty) || 0)) : "—"; })()}</td>
                {draft && <td className="p-2"><button aria-label="Remove line" onClick={() => setLines(lines.filter((_, j) => j !== i))} className="text-muted">×</button></td>}
              </tr>
            ))}
          </tbody>
          <tfoot><tr className="font-semibold"><td colSpan={5} className="p-2 text-right">Total</td><td className="p-2 text-right tabular-nums">{fmt(total)}</td></tr></tfoot>
        </table>
      </div>
      {draft && (
        <div className="space-y-3 rounded-2xl border border-line bg-surface p-4 text-sm print:hidden">
          <button onClick={() => setLines([...lines, { id: null, sku: "", name: "", qty: "1", cost: "", received: 0, bin: "" }])} className="rounded-full border border-line px-3 py-1.5 font-semibold">Add a line</button>
          <div className="grid gap-3 sm:grid-cols-2">
            <label>Needed by<input type="date" className={cell} value={expected} onChange={(e) => setExpected(e.target.value)} /></label>
            <label>Note to the vendor<input className={cell} value={note} onChange={(e) => setNote(e.target.value)} /></label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button disabled={busy} onClick={() => run(() => savePo(p.id, { expected, note, lines }), "Saved.")} className="rounded-full border border-line px-4 py-2 font-semibold">Save draft</button>
            <button disabled={busy} onClick={() => run(async () => { const s = await savePo(p.id, { expected, note, lines }); return s.ok ? sendPo(p.id) : s; }, "Sent to the vendor.")} className="rounded-full bg-foreground px-4 py-2 font-semibold text-background">Save and send to vendor</button>
            <button disabled={busy} onClick={() => { if (confirm("Cancel this purchase order?")) run(() => cancelPo(p.id), "Cancelled."); }} className="ml-auto rounded-full px-4 py-2 font-semibold text-red-700 dark:text-red-300">Cancel</button>
          </div>
        </div>
      )}
      {["sent", "partial"].includes(p.status) && p.canReceive && (
        <section className="space-y-2 rounded-2xl border border-line bg-surface p-4 text-sm print:hidden">
          <h2 className="font-semibold">Receive what arrived</h2>
          <p className="text-xs text-muted">Count each item, and write down the lot number and expiration date from the box. Each row goes on the shelf as its own lot.</p>
          {p.lines.filter((l) => Number(l.qty) > l.received).map((l) => (
            <div key={l.id} className="grid grid-cols-2 items-end gap-2 sm:grid-cols-5">
              <span className="col-span-2 sm:col-span-1"><span className="font-mono text-xs">{l.sku}</span><span className="block">{l.name}</span><span className="text-xs text-muted">{Number(l.qty) - l.received} still expected</span></span>
              <label className="text-xs">Arrived<input inputMode="numeric" className={cell} value={rec[l.id!]?.qty ?? ""} onChange={(e) => setRec({ ...rec, [l.id!]: { ...rec[l.id!], qty: e.target.value } })} /></label>
              <label className="text-xs">Lot<input className={cell} value={rec[l.id!]?.lot ?? ""} onChange={(e) => setRec({ ...rec, [l.id!]: { ...rec[l.id!], lot: e.target.value } })} /></label>
              <label className="text-xs">Expires<input type="date" className={cell} value={rec[l.id!]?.expires ?? ""} onChange={(e) => setRec({ ...rec, [l.id!]: { ...rec[l.id!], expires: e.target.value } })} /></label>
              <label className="text-xs">Bin<input className={cell} value={rec[l.id!]?.bin ?? ""} onChange={(e) => setRec({ ...rec, [l.id!]: { ...rec[l.id!], bin: e.target.value } })} /></label>
            </div>
          ))}
          <button disabled={busy} onClick={() => run(() => receivePo(p.id, Object.entries(rec).map(([lineId, x]) => ({ lineId, ...x, expectedReceived: receiptBaseline[lineId] ?? -1 }))), "Received.")} className="rounded-full bg-foreground px-4 py-2 font-semibold text-background">Receive into stock</button>
        </section>
      )}
      <div className="flex gap-2 print:hidden"><button onClick={() => window.print()} className="rounded-full border border-line px-4 py-2 text-sm font-semibold">Print</button></div>
      {msg && <p role="status" className="text-sm">{msg}</p>}
    </div>
  );
}
