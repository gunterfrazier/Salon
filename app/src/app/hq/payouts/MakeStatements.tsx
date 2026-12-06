"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { makeStatements } from "./actions";

export default function MakeStatements() {
  const router = useRouter();
  const [msg, setMsg] = useState("");
  const [busy, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button disabled={busy} onClick={() => start(async () => { const r = await makeStatements(); setMsg(r.ok ? r.note ?? "" : r.error); router.refresh(); })} className="rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background disabled:opacity-50">{busy ? "Working…" : "Make this month's statements"}</button>
      {msg && <p role="status" className="text-sm text-muted">{msg}</p>}
    </div>
  );
}
