"use client";

import { useState, useTransition } from "react";
import { lotNotice } from "../actions";

export default function LotNotice({ lot }: { lot: string }) {
  const [text, setText] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, start] = useTransition();
  return (
    <section className="space-y-2 rounded-2xl border border-amber-500/50 bg-amber-500/10 p-4 text-sm">
      <h2 className="font-semibold">Send a notice to these salons</h2>
      <p className="text-xs text-muted">Emailed to each salon&rsquo;s owner and whoever placed the order. Use it for recalls or quality problems with this lot.</p>
      <textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder={`Please stop using lot ${lot} of … and set it aside. We'll replace it free of charge.`} className="w-full rounded-xl border border-line bg-background px-3 py-2" />
      <button disabled={busy || text.trim().length < 10} onClick={() => { if (confirm("Email this notice to every salon that received the lot?")) start(async () => { const r = await lotNotice(lot, text); setMsg(r.ok ? r.note ?? "Sent." : r.error); }); }} className="rounded-full bg-foreground px-4 py-2 font-semibold text-background disabled:opacity-50">Send notice</button>
      {msg && <p role="status">{msg}</p>}
    </section>
  );
}
