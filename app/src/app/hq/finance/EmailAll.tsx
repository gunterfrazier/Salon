"use client";

import { useState, useTransition } from "react";
import { emailAllStatements } from "./actions";

export default function EmailAll({ count }: { count: number }) {
  const [msg, setMsg] = useState("");
  const [busy, start] = useTransition();
  if (!count) return null;
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <button disabled={busy} onClick={() => confirm(`Email a statement to all ${count} salons with a balance?`) && start(async () => { const r = await emailAllStatements(); setMsg(r.ok ? r.note ?? "" : r.error); })} className="rounded-full border border-line px-4 py-2 font-semibold">{busy ? "Sending…" : "Email monthly statements"}</button>
      {msg && <p role="status" className="text-muted">{msg}</p>}
    </div>
  );
}
