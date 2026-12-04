"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { reopenEvaluation, signAsStylist } from "../actions";

export function PrintButton() {
  return <button type="button" onClick={() => window.print()} className="rounded-full border border-line px-4 py-2 text-sm font-semibold print:hidden">Print</button>;
}

/** The team member reads it, may comment, and signs. */
export function StylistSign({ id }: { id: string }) {
  const router = useRouter();
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  return (
    <section className="space-y-2 rounded-2xl border border-line bg-surface p-4 print:hidden">
      <h2 className="font-semibold">Sign your evaluation</h2>
      <p className="text-sm text-muted">Signing means you&rsquo;ve read it. You don&rsquo;t have to agree, and you can add your side below.</p>
      <label className="block text-sm">Your comment (optional)
        <textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={2000} rows={3} className="mt-1 w-full rounded-xl border border-line bg-background px-3 py-2" />
      </label>
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
      <button disabled={busy} onClick={() => start(async () => { const r = await signAsStylist(id, comment); if (!r.ok) setError(r.error); else router.refresh(); })}
        className="rounded-full bg-foreground px-5 py-2 text-sm font-semibold text-background disabled:opacity-50">{busy ? "Signing…" : "Sign"}</button>
    </section>
  );
}

/** Before the team member signs, the manager can take it back to a draft. */
export function ManagerActions({ id }: { id: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-3 print:hidden">
      <button disabled={busy} onClick={() => start(async () => { const r = await reopenEvaluation(id); if (!r.ok) setError(r.error); else router.refresh(); })}
        className="rounded-full border border-line px-4 py-2 text-sm font-semibold">Reopen to edit</button>
      <span className="text-xs text-muted">Waiting for the team member to sign. Reopening removes your signature.</span>
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
    </div>
  );
}
