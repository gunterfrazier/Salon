"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { TOPICS } from "@/lib/support/tickets";
import { openTicket } from "./actions";

const field = "mt-1 w-full rounded-xl border border-line bg-background px-3 py-2";

export default function NewTicket({ startOpen, from }: { startOpen: boolean; from?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(startOpen);
  const [v, setV] = useState({ topic: "other", subject: "", body: "", urgent: false });
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  if (!open) return <button onClick={() => setOpen(true)} className="w-full rounded-2xl border border-line bg-surface p-4 text-left font-semibold">Contact support<span className="block text-sm font-normal text-muted">Questions, problems or ideas. A person at Chairvana reads every one.</span></button>;
  return (
    <form className="space-y-3 rounded-2xl border border-line bg-surface p-4" onSubmit={(e) => {
      e.preventDefault();
      setError("");
      start(async () => {
        const r = await openTicket({ ...v, pageUrl: from });
        if (!r.ok) return setError(r.error);
        router.push(`/app/help/tickets/${r.id}`);
      });
    }}>
      <h2 className="font-semibold">Contact support</h2>
      <label className="block text-sm">What&rsquo;s it about?
        <select className={field} value={v.topic} onChange={(e) => setV({ ...v, topic: e.target.value })}>{TOPICS.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</select>
      </label>
      <label className="block text-sm">Subject<input className={field} maxLength={160} required value={v.subject} onChange={(e) => setV({ ...v, subject: e.target.value })} placeholder="e.g. Receipts won't print" /></label>
      <label className="block text-sm">What&rsquo;s happening?<textarea className={field} rows={5} required maxLength={10000} value={v.body} onChange={(e) => setV({ ...v, body: e.target.value })} placeholder="What you tried, what you expected, and what happened instead." /></label>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={v.urgent} onChange={(e) => setV({ ...v, urgent: e.target.checked })} /><span>It&rsquo;s urgent: we can&rsquo;t book, check out or use the app<span className="block text-xs text-muted">Urgent tickets get a reply within an hour during business hours.</span></span></label>
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
      <button disabled={busy} className="rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background disabled:opacity-50">{busy ? "Sending…" : "Send to support"}</button>
    </form>
  );
}
