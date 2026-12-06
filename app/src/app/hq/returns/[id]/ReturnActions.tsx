"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { approveReturn, receiveReturn, rejectReturn } from "../actions";

const field = "mt-1 w-full rounded-xl border border-line bg-background px-3 py-2";
type Outcome = "restock" | "write_off" | "to_vendor";

export default function ReturnActions({ id, status, sendBack, suggested, labels, hasLabel, lines }: { id: string; status: string; sendBack: boolean; suggested: number; labels: boolean; hasLabel: boolean; lines: { id: string; name: string; qty: number }[] }) {
  const router = useRouter();
  const [credit, setCredit] = useState((suggested / 100).toFixed(2));
  const [back, setBack] = useState(sendBack);
  const [label, setLabel] = useState(labels);
  const [note, setNote] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [outcomes, setOutcomes] = useState<Record<string, Outcome>>(() => Object.fromEntries(lines.map((l) => [l.id, "restock"])));
  const [bin, setBin] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, start] = useTransition();
  const run = (f: () => Promise<{ ok: true; note?: string } | { ok: false; error: string }>) => start(async () => { setMsg(""); const r = await f(); setMsg(r.ok ? r.note ?? "" : r.error); if (r.ok) router.refresh(); });
  const box = "space-y-3 rounded-2xl border border-line bg-surface p-4 text-sm";

  if (status === "requested") return (
    <section className={box}>
      <h2 className="font-semibold">Decide</h2>
      <label className="block">Credit to the salon ($)<input inputMode="decimal" className={field} value={credit} onChange={(e) => setCredit(e.target.value)} /><span className="text-xs text-muted">Suggested: what they paid, with tax.</span></label>
      <label className="flex items-center gap-2"><input type="checkbox" checked={back} onChange={(e) => setBack(e.target.checked)} />They need to send it back</label>
      {back && <label className={`flex items-center gap-2 ${labels ? "" : "opacity-60"}`}><input type="checkbox" disabled={!labels} checked={label && labels} onChange={(e) => setLabel(e.target.checked)} />Email a free return label{!labels && " (labels aren't set up)"}</label>}
      <label className="block">Note to the salon (optional)<textarea className={field} rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      <button disabled={busy} onClick={() => run(() => approveReturn(id, { creditCents: Math.round(Number(credit) * 100) || 0, sendBack: back, label, note }))} className="w-full rounded-full bg-foreground px-4 py-2.5 font-semibold text-background disabled:opacity-50">{busy ? "Working…" : back ? "Approve, wait for return" : "Approve and credit now"}</button>
      {rejecting ? (
        <div className="space-y-2"><label className="block">Why not?<textarea className={field} rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></label><button disabled={busy} onClick={() => run(() => rejectReturn(id, note))} className="rounded-full border border-line px-4 py-2 font-semibold">Send and close</button></div>
      ) : <button onClick={() => setRejecting(true)} className="text-xs font-semibold underline">Don&apos;t approve</button>}
      {msg && <p role="status" className="text-amber-700 dark:text-amber-300">{msg}</p>}
    </section>
  );
  if (status === "approved") return (
    <section className={box}>
      <h2 className="font-semibold">When it comes back</h2>
      {!hasLabel && <p className="text-xs text-muted">No return label was made. Send the salon one if they need it.</p>}
      {lines.map((l) => (
        <label key={l.id} className="block">{l.qty} × {l.name}
          <select className={field} value={outcomes[l.id]} onChange={(e) => setOutcomes({ ...outcomes, [l.id]: e.target.value as Outcome })}><option value="restock">Back in stock</option><option value="write_off">Write off (damaged)</option><option value="to_vendor">Send to vendor</option></select>
        </label>
      ))}
      {Object.values(outcomes).includes("restock") && <label className="block">Shelf or bin (optional)<input className={field} value={bin} onChange={(e) => setBin(e.target.value)} /></label>}
      <button disabled={busy} onClick={() => run(() => receiveReturn(id, outcomes, bin))} className="w-full rounded-full bg-foreground px-4 py-2.5 font-semibold text-background disabled:opacity-50">{busy ? "Working…" : "Received, add the credit"}</button>
      {msg && <p role="status" className="text-red-700 dark:text-red-300">{msg}</p>}
    </section>
  );
  return null;
}
