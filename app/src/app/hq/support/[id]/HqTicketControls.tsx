"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { hqReply, updateTicket } from "../actions";

type Opt = { key: string; label: string };
const sel = "mt-1 w-full rounded-xl border border-line bg-background px-3 py-2";

/** "reply": the reply box (to the salon, or an internal note), with saved replies. "fields": status, priority and owner. */
export default function HqTicketControls(p: { id: string; status: string; priority: string; assignee: string | null; people: { id: string; name: string }[]; replies: { id: string; title: string; body: string }[]; statuses: Opt[]; priorities: Opt[]; mode: "reply" | "fields" }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(false);
  const [after, setAfter] = useState("waiting");
  const [err, setErr] = useState("");
  const [busy, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, clear = false) => start(async () => {
    setErr("");
    const r = await fn();
    if (!r.ok) return setErr(r.error ?? "Something went wrong.");
    if (clear) setBody("");
    router.refresh();
  });

  if (p.mode === "fields") {
    return (
      <section className="space-y-2 rounded-2xl border border-line bg-surface p-3">
        <label className="block">Status<select className={sel} value={p.status} disabled={busy} onChange={(e) => run(() => updateTicket(p.id, { status: e.target.value }))}>{p.statuses.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select></label>
        <label className="block">Priority<select className={sel} value={p.priority} disabled={busy} onChange={(e) => run(() => updateTicket(p.id, { priority: e.target.value }))}>{p.priorities.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select></label>
        <label className="block">Owner<select className={sel} value={p.assignee ?? ""} disabled={busy} onChange={(e) => run(() => updateTicket(p.id, { assignee: e.target.value || null }))}><option value="">Unassigned</option>{p.people.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        {err && <p role="alert" className="text-red-700 dark:text-red-300">{err}</p>}
      </section>
    );
  }
  return (
    <section className={`space-y-2 rounded-2xl border p-3 ${internal ? "border-amber-500/50 bg-amber-500/10" : "border-line bg-surface"}`}>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button type="button" onClick={() => setInternal(false)} className={`rounded-full px-3 py-1 font-semibold ${!internal ? "bg-foreground text-background" : "border border-line"}`}>Reply to salon</button>
        <button type="button" onClick={() => setInternal(true)} className={`rounded-full px-3 py-1 font-semibold ${internal ? "bg-foreground text-background" : "border border-line"}`}>Internal note</button>
        {!internal && p.replies.length > 0 && (
          <select aria-label="Insert a saved reply" className="ml-auto rounded-xl border border-line bg-background px-2 py-1" value="" onChange={(e) => { const r = p.replies.find((x) => x.id === e.target.value); if (r) setBody((b) => (b ? `${b}\n\n${r.body}` : r.body)); }}>
            <option value="">Saved replies…</option>
            {p.replies.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
          </select>
        )}
      </div>
      <textarea aria-label={internal ? "Internal note" : "Reply"} rows={6} maxLength={10000} value={body} onChange={(e) => setBody(e.target.value)} placeholder={internal ? "Only HQ sees this." : "The salon gets this in Help and by email."} className="w-full rounded-xl border border-line bg-background px-3 py-2 text-sm" />
      {err && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{err}</p>}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {!internal && <label>Then set to <select className="rounded-xl border border-line bg-background px-2 py-1" value={after} onChange={(e) => setAfter(e.target.value)}><option value="waiting">Waiting on the salon</option><option value="open">Open</option><option value="solved">Solved</option></select></label>}
        <button disabled={busy || !body.trim()} onClick={() => run(() => hqReply(p.id, body, { internal, status: internal ? undefined : after }), true)} className="ml-auto rounded-full bg-foreground px-5 py-2 font-semibold text-background disabled:opacity-50">{internal ? "Add note" : "Send reply"}</button>
      </div>
    </section>
  );
}
