"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { replyTicket } from "../../actions";

export default function TicketReply({ id, closed, solved }: { id: string; closed: boolean; solved: boolean }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  if (closed) return <p className="rounded-xl border border-line bg-surface p-3 text-sm text-muted">This ticket is closed. Need more help? Open a new one from Help.</p>;
  const send = (markSolved: boolean) => start(async () => {
    setError("");
    const r = await replyTicket(id, body, markSolved);
    if (!r.ok) return setError(r.error);
    setBody("");
    router.refresh();
  });
  return (
    <div className="space-y-2 rounded-2xl border border-line bg-surface p-3">
      <textarea aria-label="Your reply" rows={4} maxLength={10000} value={body} onChange={(e) => setBody(e.target.value)} placeholder={solved ? "Still having trouble? Reply to reopen it." : "Write a reply"} className="w-full rounded-xl border border-line bg-background px-3 py-2" />
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button disabled={busy || !body.trim()} onClick={() => send(false)} className="rounded-full bg-foreground px-5 py-2 text-sm font-semibold text-background disabled:opacity-50">Send</button>
        {!solved && <button disabled={busy} onClick={() => send(true)} className="rounded-full border border-line px-4 py-2 text-sm font-semibold">{body.trim() ? "Send and mark solved" : "It's solved"}</button>}
      </div>
    </div>
  );
}
