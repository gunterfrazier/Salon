"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { emailStatement, recordPayment, setStatementEmail } from "../../actions";

const field = "mt-1 w-full rounded-xl border border-line bg-background px-3 py-2";

export default function StatementActions({ businessId, statementEmail, lastSent, today }: { businessId: string; statementEmail: string; lastSent: string | null; today: string }) {
  const router = useRouter();
  const [p, setP] = useState({ amount: "", method: "check", reference: "", receivedOn: today, note: "" });
  const [email, setEmail] = useState(statementEmail);
  const [msg, setMsg] = useState("");
  const [busy, start] = useTransition();
  const run = (f: () => Promise<{ ok: true; note?: string } | { ok: false; error: string }>, reset?: () => void) => start(async () => { const r = await f(); setMsg(r.ok ? r.note ?? "Done." : r.error); if (r.ok) { reset?.(); router.refresh(); } });
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <section className="space-y-2 rounded-2xl border border-line bg-surface p-4 text-sm">
        <h2 className="font-semibold">Record a payment</h2>
        <div className="grid grid-cols-2 gap-2">
          <label>Amount ($)<input inputMode="decimal" className={field} value={p.amount} onChange={(e) => setP({ ...p, amount: e.target.value })} /></label>
          <label>How<select className={field} value={p.method} onChange={(e) => setP({ ...p, method: e.target.value })}><option value="check">Check</option><option value="ach">ACH</option><option value="card">Card by phone</option><option value="cash">Cash</option><option value="other">Other</option></select></label>
          <label>Check # or reference<input className={field} value={p.reference} onChange={(e) => setP({ ...p, reference: e.target.value })} /></label>
          <label>Received<input type="date" max={today} className={field} value={p.receivedOn} onChange={(e) => setP({ ...p, receivedOn: e.target.value })} /></label>
        </div>
        <p className="text-xs text-muted">Applied to the oldest invoices first. Anything extra becomes credit on their account.</p>
        <button disabled={busy || !p.amount} onClick={() => run(() => recordPayment(businessId, p), () => setP({ ...p, amount: "", reference: "", note: "" }))} className="rounded-full bg-foreground px-5 py-2 font-semibold text-background disabled:opacity-50">Record payment</button>
      </section>
      <section className="space-y-2 rounded-2xl border border-line bg-surface p-4 text-sm">
        <h2 className="font-semibold">Statement</h2>
        <label className="block">Send statements to<input type="email" className={field} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="The salon owner(s)" /></label>
        <div className="flex flex-wrap gap-2">
          <button disabled={busy} onClick={() => run(() => setStatementEmail(businessId, email))} className="rounded-full border border-line px-4 py-2 font-semibold">Save email</button>
          <button disabled={busy} onClick={() => run(() => emailStatement(businessId))} className="rounded-full border border-line px-4 py-2 font-semibold">Email statement</button>
          <button onClick={() => window.print()} className="rounded-full border border-line px-4 py-2 font-semibold">Print</button>
        </div>
        {lastSent && <p className="text-xs text-muted">Last sent {new Date(lastSent).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</p>}
      </section>
      {msg && <p role="status" className="text-sm md:col-span-2">{msg}</p>}
    </div>
  );
}
