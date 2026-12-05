"use client";

import { useState, useTransition } from "react";
import { startSupport } from "@/app/hq/access/actions";

/** Opens the salon's app as Chairvana support for one hour. A reason is required; the owner is told. */
export default function OpenSalonButton({ businessId, ticketId, defaultReason = "" }: { businessId: string; ticketId?: string; defaultReason?: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(defaultReason);
  const [err, setErr] = useState("");
  const [busy, start] = useTransition();
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="rounded-full bg-foreground px-4 py-2 text-sm font-semibold text-background">Open this salon as support</button>;
  return (
    <form className="space-y-2 rounded-2xl border border-line bg-surface p-3 text-sm" onSubmit={(e) => { e.preventDefault(); setErr(""); start(async () => { const r = await startSupport(businessId, reason, ticketId ?? null); if (r && !r.ok) setErr(r.error); }); }}>
      <p className="text-muted">You&rsquo;ll see and use their app as a manager for <strong className="text-foreground">1 hour</strong>. The owner gets an email, and everything you do goes in their Activity log and the HQ audit log.</p>
      <label className="block">Why are you opening it?<input required minLength={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Ticket #1004, printer setup" className="mt-1 w-full rounded-xl border border-line bg-background px-3 py-2" /></label>
      {err && <p role="alert" className="text-red-700 dark:text-red-300">{err}</p>}
      <div className="flex gap-2">
        <button disabled={busy} className="rounded-full bg-foreground px-4 py-2 font-semibold text-background disabled:opacity-50">{busy ? "Opening…" : "Open for 1 hour"}</button>
        <button type="button" onClick={() => setOpen(false)} className="rounded-full border border-line px-4 py-2 font-semibold">Cancel</button>
      </div>
    </form>
  );
}
