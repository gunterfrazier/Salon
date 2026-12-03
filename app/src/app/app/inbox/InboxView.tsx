"use client";

import { useState, useTransition } from "react";
import { assign, postTeamMessage, reply, setOpen } from "./actions";

const btn = "rounded-lg border border-line px-3 py-2 text-sm font-semibold hover:bg-background disabled:opacity-60";
const primary = "rounded-lg bg-foreground px-4 py-2 text-sm font-semibold text-background disabled:opacity-60";
const DELIVERY: Record<string, string> = { queued: "Sending…", sending: "Sending…", sent: "Sent", delivered: "Delivered", failed: "Not sent", skipped: "Not sent" };

export function ThreadPane({ thread, messages, people, me }: {
  thread: { id: string; title: string; contactShown: string; channel: string; status: "open" | "closed"; assignedTo: string | null; clientId: string | null };
  messages: { id: string; direction: "in" | "out"; body: string; when: React.ReactNode; author: string | null; delivery: { status: string; error: string | null } | null }[];
  people: { id: string; name: string }[];
  me: string;
}) {
  const [pending, start] = useTransition();
  const [text, setText] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const run = (f: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) => start(async () => {
    const r = await f();
    setMsg(r.ok ? null : (r.error ?? "Something went wrong."));
    if (r.ok) after?.();
  });

  return (
    <div className="space-y-3 rounded-2xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">{thread.title}</h2>
          <p className="text-sm text-muted">{thread.channel === "sms" ? "Text" : "Email"} · {thread.contactShown}{thread.clientId && <> · <a href={`/app/clients/${thread.clientId}`} className="underline">Client profile</a></>}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-sm">
            <span className="sr-only">Assigned to</span>
            <select value={thread.assignedTo ?? ""} disabled={pending} onChange={(e) => run(() => assign(thread.id, e.target.value || null))} className="rounded-lg border border-line bg-background px-2 py-2">
              <option value="">Unassigned</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.id === me ? `Me (${p.name})` : p.name}</option>)}
            </select>
          </label>
          <button disabled={pending} onClick={() => run(() => setOpen(thread.id, thread.status === "closed"))} className={btn}>{thread.status === "closed" ? "Reopen" : "Close"}</button>
        </div>
      </div>

      <ol aria-label="Messages" className="max-h-[28rem] space-y-2 overflow-y-auto">
        {messages.length === 0 && <li className="text-sm text-muted">No messages yet.</li>}
        {messages.map((m) => (
          <li key={m.id} className={`flex ${m.direction === "out" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[80%] space-y-1 rounded-2xl px-3 py-2 text-sm ${m.direction === "out" ? "bg-foreground text-background" : "bg-background"}`}>
              <p className="whitespace-pre-wrap break-words">{m.body}</p>
              <p className={`text-xs ${m.direction === "out" ? "opacity-80" : "text-muted"}`}>
                {m.direction === "out" ? `${m.author ?? "Team"} · ` : ""}{m.when}
                {m.delivery && ` · ${DELIVERY[m.delivery.status] ?? m.delivery.status}`}
              </p>
              {m.delivery?.error && ["failed", "skipped"].includes(m.delivery.status) && <p className="text-xs opacity-90">{m.delivery.error}</p>}
            </div>
          </li>
        ))}
      </ol>

      {thread.channel === "sms" ? (
        <form onSubmit={(e) => { e.preventDefault(); run(() => reply(thread.id, text), () => setText("")); }} className="space-y-2">
          <label className="block text-sm">
            <span className="sr-only">Reply</span>
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={1600} placeholder="Type a reply…" className="w-full rounded-lg border border-line bg-background px-3 py-2" />
          </label>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-muted">{text.length > 160 ? `${Math.ceil(text.length / 153)} texts` : "Sent as a text from the salon number"}</span>
            <button disabled={pending || !text.trim()} className={primary}>{pending ? "Sending…" : "Send"}</button>
          </div>
        </form>
      ) : (
        <p className="text-sm text-muted">Reply to emails from the salon&apos;s mailbox.</p>
      )}
      {msg && <p role="alert" className="text-sm font-semibold">{msg}</p>}
    </div>
  );
}

export function TeamChat({ me, names, messages }: { me: string; names: Record<string, string>; messages: { id: string; author: string | null; body: string; when: React.ReactNode }[] }) {
  const [pending, start] = useTransition();
  const [text, setText] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <section aria-label="Team chat" className="space-y-3 rounded-2xl border border-line bg-surface p-4">
      <p className="text-sm text-muted">For the team only. Clients never see these messages.</p>
      <ol aria-label="Team messages" className="max-h-[32rem] space-y-2 overflow-y-auto">
        {messages.length === 0 && <li className="text-sm text-muted">No messages yet. Say hi to the team.</li>}
        {messages.map((m) => (
          <li key={m.id} className="text-sm">
            <span className="font-semibold">{m.author === me ? "You" : m.author ? names[m.author] ?? "Former team member" : "Team"}</span>
            <span className="text-xs text-muted"> · {m.when}</span>
            <p className="whitespace-pre-wrap break-words">{m.body}</p>
          </li>
        ))}
      </ol>
      <form onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await postTeamMessage(text); if (r.ok) setText(""); setMsg(r.ok ? null : r.error); }); }} className="flex gap-2">
        <label className="flex-1">
          <span className="sr-only">Message the team</span>
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} placeholder="Message the team…" className="w-full rounded-lg border border-line bg-background px-3 py-2" />
        </label>
        <button disabled={pending || !text.trim()} className={primary}>Send</button>
      </form>
      {msg && <p role="alert" className="text-sm font-semibold">{msg}</p>}
    </section>
  );
}
