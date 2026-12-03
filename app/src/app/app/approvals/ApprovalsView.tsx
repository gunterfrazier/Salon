"use client";

import { useViewerZone } from "@/lib/time/viewer";
import { formatDateTime } from "@/lib/time/zone";
import { useState, useTransition } from "react";
import { APPROVAL_KINDS, type ApprovalKind } from "@/lib/approvals/rules";
import type { ApprovalRow } from "@/lib/approvals/server";
import { decide } from "./actions";

const btn = "rounded-lg border border-line px-3 py-2 text-sm font-semibold hover:bg-background disabled:opacity-60";
const primary = "rounded-lg bg-foreground px-3 py-2 text-sm font-semibold text-background disabled:opacity-60";
const STATUS: Record<string, string> = { approved: "Approved", denied: "Denied", cancelled: "Cancelled", pending: "Waiting" };

export default function ApprovalsView({ open, decided, names, me, isOwner, timezone }: {
  open: ApprovalRow[];
  decided: ApprovalRow[];
  names: Record<string, string>;
  me: string;
  isOwner: boolean;
  timezone: string;
}) {
  const [pending, start] = useTransition();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const view = useViewerZone(timezone);
  const when = (iso: string) => formatDateTime(new Date(iso), view, { year: false });
  const who = (id: string | null) => (id ? names[id] ?? "Former team member" : "Someone");
  const act = (id: string, d: "approve" | "deny" | "cancel") => start(async () => {
    const r = await decide(id, d, notes[id] ?? "");
    setMsg(r.ok ? (r.message ?? "Done.") : r.error);
  });

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-4">
      <header>
        <h1 className="font-display text-3xl">Approvals</h1>
        <p className="text-sm text-muted">Refunds, voids, big discounts, time clock fixes and other requests that need a manager. Every decision is kept in the activity log.</p>
      </header>

      <section aria-labelledby="open-h" className="space-y-3">
        <h2 id="open-h" className="text-lg font-semibold">Waiting ({open.length})</h2>
        {open.length === 0 && <p className="rounded-xl border border-line bg-surface p-4 text-sm text-muted">Nothing is waiting on you.</p>}
        {open.map((a) => {
          const own = a.requested_by === me;
          return (
            <article key={a.id} className="space-y-2 rounded-2xl border border-line bg-surface p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-semibold">{a.summary}</h3>
                <span className="text-xs font-semibold uppercase tracking-wide text-muted">{APPROVAL_KINDS[a.kind as ApprovalKind] ?? a.kind}</span>
              </div>
              <p className="text-sm text-muted">Asked by {who(a.requested_by)} · {when(a.created_at)}</p>
              {a.reason && <p className="text-sm">“{a.reason}”</p>}
              <label className="block text-sm">
                <span className="sr-only">Note for {a.summary}</span>
                <input value={notes[a.id] ?? ""} onChange={(e) => setNotes({ ...notes, [a.id]: e.target.value })} maxLength={500} placeholder="Note (optional)" className="w-full rounded-lg border border-line bg-background px-3 py-2" />
              </label>
              <div className="flex flex-wrap gap-2">
                {(!own || isOwner) && <button disabled={pending} onClick={() => act(a.id, "approve")} className={primary}>Approve</button>}
                <button disabled={pending} onClick={() => act(a.id, "deny")} className={btn}>Deny</button>
                {own && <button disabled={pending} onClick={() => act(a.id, "cancel")} className="text-sm underline">Cancel my request</button>}
                {own && !isOwner && <span className="self-center text-xs text-muted">Someone else approves your own requests.</span>}
              </div>
            </article>
          );
        })}
      </section>

      {decided.length > 0 && (
        <section aria-labelledby="done-h" className="space-y-2">
          <h2 id="done-h" className="text-lg font-semibold">Recently decided</h2>
          <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
            {decided.map((a) => (
              <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3 text-sm">
                <span>{a.summary}</span>
                <span className="text-muted">{STATUS[a.status]} by {who(a.decided_by)}{a.decided_at ? ` · ${when(a.decided_at)}` : ""}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {msg && <p role="status" className="text-sm font-semibold">{msg}</p>}
    </main>
  );
}
