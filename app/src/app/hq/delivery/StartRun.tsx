"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { startRun } from "./actions";

/** Marks the packed orders as out for delivery (the salons get a heads-up). */
export default function StartRun({ orderIds }: { orderIds: string[] }) {
  const router = useRouter();
  const [msg, setMsg] = useState("");
  const [busy, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button disabled={busy} onClick={() => start(async () => { const r = await startRun(orderIds); setMsg(r.ok ? `${r.moved} salon${r.moved === 1 ? "" : "s"} told it's on the way.` : r.error); router.refresh(); })} className="rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background disabled:opacity-50">{busy ? "Starting…" : "Load the truck and start the run"}</button>
      {msg && <p role="status" className="text-sm text-muted">{msg}</p>}
    </div>
  );
}
