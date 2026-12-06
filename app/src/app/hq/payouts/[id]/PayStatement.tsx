"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { payStatement, voidStatement } from "../actions";

const field = "mt-1 w-full rounded-xl border border-line bg-background px-3 py-2";

export default function PayStatement({ id, negative }: { id: string; negative: boolean }) {
  const router = useRouter();
  const [method, setMethod] = useState<"ach" | "check" | "credit" | "other">(negative ? "other" : "ach");
  const [ref, setRef] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, start] = useTransition();
  const run = (f: () => Promise<{ ok: true; note?: string } | { ok: false; error: string }>) => start(async () => { const r = await f(); setMsg(r.ok ? "" : r.error); if (r.ok) router.refresh(); });
  return (
    <section className="space-y-3 rounded-2xl border border-line bg-surface p-4 text-sm">
      <h2 className="font-semibold">{negative ? "Settle" : "Record payment"}</h2>
      <div className="grid gap-2 sm:grid-cols-2">
        <label>How<select className={field} value={method} onChange={(e) => setMethod(e.target.value as typeof method)}>{!negative && <><option value="ach">ACH</option><option value="check">Check</option><option value="credit">Supply credit</option></>}<option value="other">Other</option></select></label>
        <label>Reference (check #, ACH trace…)<input className={field} value={ref} onChange={(e) => setRef(e.target.value)} /></label>
      </div>
      {negative && <p className="text-xs text-muted">This salon owes Hairvana for refunds. Take it out of their next statement (undo this one and include it next month), or settle it another way and record it here.</p>}
      <div className="flex flex-wrap gap-2">
        <button disabled={busy} onClick={() => run(() => payStatement(id, method, ref))} className="rounded-full bg-foreground px-5 py-2 font-semibold text-background disabled:opacity-50">{negative ? "Mark settled" : "Mark paid and email the salon"}</button>
        <button disabled={busy} onClick={() => run(() => voidStatement(id))} className="rounded-full border border-line px-4 py-2 font-semibold">Undo statement</button>
      </div>
      {msg && <p role="alert" className="text-red-700 dark:text-red-300">{msg}</p>}
    </section>
  );
}
