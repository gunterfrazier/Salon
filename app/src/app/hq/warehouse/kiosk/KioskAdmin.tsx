"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addKiosk, revokeKiosk, saveLocker } from "./actions";

const field = "rounded-xl border border-line bg-background px-3 py-2";
type K = { id: string; name: string; paired: boolean; lastSeen: string | null; pending: boolean };
type L = { id: string; label: string; size: string; active: boolean; holding: string | null; orderId: string | null };

export default function KioskAdmin({ kiosks, lockers }: { kiosks: K[]; lockers: L[] }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [loc, setLoc] = useState({ label: "", size: "medium" });
  const [msg, setMsg] = useState("");
  const [busy, start] = useTransition();
  const run = (f: () => Promise<{ ok: true; note?: string } | { ok: false; error: string }>, after?: () => void) => start(async () => { const r = await f(); setMsg(r.ok ? "" : r.error); if (r.ok) { after?.(); router.refresh(); } });
  return (
    <div className="space-y-4 text-sm">
      <section className="space-y-2 rounded-2xl border border-line bg-surface p-4">
        <h2 className="font-semibold">Kiosk tablets</h2>
        <ul className="divide-y divide-line">{kiosks.map((k) => <li key={k.id} className="flex items-center gap-3 py-2"><span className="flex-1"><strong>{k.name}</strong><span className="block text-xs text-muted">{k.paired ? `Set up${k.lastSeen ? ` · last seen ${new Date(k.lastSeen).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}` : ""}` : k.pending ? "Waiting for the pairing code" : "Pairing code expired"}</span></span><button disabled={busy} onClick={() => confirm(`Remove ${k.name}? It will stop working right away.`) && run(() => revokeKiosk(k.id))} className="text-xs font-semibold underline">Remove</button></li>)}{!kiosks.length && <li className="py-2 text-muted">No kiosks yet.</li>}</ul>
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex-1">New kiosk<input className={`${field} mt-1 w-full`} value={name} onChange={(e) => setName(e.target.value)} placeholder="Front counter" /></label>
          <button disabled={busy || !name.trim()} onClick={() => start(async () => { const r = await addKiosk(name); if (!r.ok) return setMsg(r.error); setCode(r.code); setName(""); router.refresh(); })} className="rounded-full bg-foreground px-4 py-2 font-semibold text-background disabled:opacity-50">Get pairing code</button>
        </div>
        {code && <p className="rounded-xl bg-background p-3">On the tablet, open <strong>/hvk</strong> and enter <span className="font-mono text-2xl font-semibold tracking-widest">{code}</span> within 15 minutes.</p>}
      </section>
      <section className="space-y-2 rounded-2xl border border-line bg-surface p-4">
        <h2 className="font-semibold">Pickup lockers</h2>
        <ul className="grid gap-2 sm:grid-cols-3">{lockers.map((l) => <li key={l.id} className={`rounded-xl border p-3 ${l.holding ? "border-foreground" : "border-line"} ${l.active ? "" : "opacity-50"}`}><p className="text-lg font-semibold">{l.label} <span className="text-xs font-normal text-muted">{l.size}</span></p><p className="text-xs">{l.holding && l.orderId ? <Link className="underline" href={`/hq/orders/${l.orderId}`}>{l.holding}</Link> : l.active ? "Empty" : "Not in use"}</p>{!l.holding && <button disabled={busy} onClick={() => run(() => saveLocker({ id: l.id, label: l.label, size: l.size, active: !l.active }))} className="mt-1 text-xs underline">{l.active ? "Take out of use" : "Put back in use"}</button>}</li>)}</ul>
        <div className="flex flex-wrap items-end gap-2">
          <label>Label<input className={`${field} mt-1 block w-24`} value={loc.label} onChange={(e) => setLoc({ ...loc, label: e.target.value })} placeholder="A1" /></label>
          <label>Size<select className={`${field} mt-1 block`} value={loc.size} onChange={(e) => setLoc({ ...loc, size: e.target.value })}><option value="small">Small</option><option value="medium">Medium</option><option value="large">Large</option></select></label>
          <button disabled={busy || !loc.label.trim()} onClick={() => run(() => saveLocker({ label: loc.label, size: loc.size, active: true }), () => setLoc({ ...loc, label: "" }))} className="rounded-full border border-line px-4 py-2 font-semibold">Add locker</button>
        </div>
      </section>
      {msg && <p role="alert" className="text-red-700 dark:text-red-300">{msg}</p>}
    </div>
  );
}
