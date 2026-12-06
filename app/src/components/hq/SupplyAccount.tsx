"use client";

import { useState, useTransition } from "react";
import { adjustCredit, certLink, reviewCert, saveSupplyAccount } from "@/app/hq/orders/actions";

type Cert = { id: string; state: string; number: string; status: string; note: string; expiresOn: string; created: string };
const field = "mt-1 w-full rounded-xl border border-line bg-background px-3 py-2";

/** A salon's supply account (terms, credit, tax, hold, delivery) and its resale certificates. */
export default function SupplyAccount({ businessId, initial, certs, balance, credit, canEdit }: { businessId: string; initial: { terms: string; creditLimit: string; taxRate: string; onHold: boolean; holdNote: string; localDelivery: boolean }; certs: Cert[]; balance: string; credit: string; canEdit: boolean }) {
  const [v, setV] = useState(initial);
  const [msg, setMsg] = useState("");
  const [busy, start] = useTransition();
  const [adj, setAdj] = useState({ amount: "", reason: "" });
  const [credits, setCredits] = useState(credit);
  return (
    <section className="space-y-3 rounded-2xl border border-line bg-surface p-4 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="font-semibold">Supply account</h2><span className="text-muted">Owed on account: <strong className="text-foreground">{balance}</strong> · Credit: <strong className="text-foreground">{credits}</strong></span></div>
      {canEdit && (
        <details className="rounded-xl border border-line p-2">
          <summary className="cursor-pointer font-semibold">Add or remove credit</summary>
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <label>Amount ($, minus to remove)<input inputMode="decimal" className={field} value={adj.amount} onChange={(e) => setAdj({ ...adj, amount: e.target.value })} /></label>
            <label className="min-w-48 flex-1">Reason<input className={field} value={adj.reason} onChange={(e) => setAdj({ ...adj, reason: e.target.value })} placeholder="e.g. Goodwill for late delivery" /></label>
            <button disabled={busy} onClick={() => start(async () => { const r = await adjustCredit(businessId, Math.round(Number(adj.amount) * 100) || 0, adj.reason); setMsg(r.ok ? "Credit updated." : r.error); if (r.ok) { setCredits(r.balance); setAdj({ amount: "", reason: "" }); } })} className="rounded-full border border-line px-4 py-2 font-semibold">Save</button>
          </div>
        </details>
      )}
      <fieldset disabled={!canEdit} className="grid gap-3 sm:grid-cols-3">
        <label>Terms<select className={field} value={v.terms} onChange={(e) => setV({ ...v, terms: e.target.value })}><option value="none">Pay as they order</option><option value="net15">Net 15</option><option value="net30">Net 30</option></select></label>
        <label>Credit limit ($)<input className={field} inputMode="decimal" value={v.creditLimit} onChange={(e) => setV({ ...v, creditLimit: e.target.value })} /></label>
        <label>Sales tax rate (%)<input className={field} inputMode="decimal" value={v.taxRate} onChange={(e) => setV({ ...v, taxRate: e.target.value })} /></label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={v.localDelivery} onChange={(e) => setV({ ...v, localDelivery: e.target.checked })} />On a local delivery route</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={v.onHold} onChange={(e) => setV({ ...v, onHold: e.target.checked })} />Hold account (card only)</label>
        {v.onHold && <label>Why (HQ only)<input className={field} value={v.holdNote} onChange={(e) => setV({ ...v, holdNote: e.target.value })} /></label>}
      </fieldset>
      {canEdit && <button disabled={busy} onClick={() => start(async () => { const r = await saveSupplyAccount(businessId, v); setMsg(r.ok ? "Saved." : r.error); })} className="rounded-full bg-foreground px-4 py-1.5 font-semibold text-background">Save account</button>}
      <div className="space-y-2 border-t border-line pt-3">
        <h3 className="font-semibold">Resale certificates</h3>
        {!certs.length && <p className="text-muted">None uploaded.</p>}
        {certs.map((c) => <CertRow key={c.id} c={c} canEdit={canEdit} onMsg={setMsg} />)}
      </div>
      {msg && <p role="status">{msg}</p>}
    </section>
  );
}

function CertRow({ c, canEdit, onMsg }: { c: Cert; canEdit: boolean; onMsg: (s: string) => void }) {
  const [note, setNote] = useState(c.note);
  const [exp, setExp] = useState(c.expiresOn);
  const [busy, start] = useTransition();
  return (
    <div className="space-y-2 rounded-xl border border-line p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>{c.state}{c.number ? ` #${c.number}` : ""} · uploaded {c.created} · <strong>{c.status}</strong></span>
        <button className="underline" onClick={() => start(async () => { const r = await certLink(c.id); if (r.ok) window.open(r.url, "_blank", "noopener"); else onMsg(r.error); })}>View</button>
      </div>
      {canEdit && (
        <div className="flex flex-wrap items-end gap-2">
          <label>Expires (optional)<input type="date" className={field} value={exp} onChange={(e) => setExp(e.target.value)} /></label>
          <label className="flex-1">Note to salon<input className={field} value={note} onChange={(e) => setNote(e.target.value)} /></label>
          <button disabled={busy} onClick={() => start(async () => { const r = await reviewCert(c.id, "approved", note, exp); onMsg(r.ok ? "Approved." : r.error); })} className="rounded-full bg-foreground px-3 py-2 font-semibold text-background">Approve</button>
          <button disabled={busy} onClick={() => start(async () => { const r = await reviewCert(c.id, "rejected", note, exp); onMsg(r.ok ? "Not accepted." : r.error); })} className="rounded-full border border-line px-3 py-2 font-semibold">Reject</button>
        </div>
      )}
    </div>
  );
}
