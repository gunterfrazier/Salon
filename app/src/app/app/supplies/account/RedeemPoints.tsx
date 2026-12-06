"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { redeemPoints } from "../actions";

export default function RedeemPoints({ ready }: { ready: boolean }) {
  const router = useRouter();
  const [msg, setMsg] = useState("");
  const [busy, start] = useTransition();
  return (
    <div className="mt-2 flex flex-wrap items-center gap-3">
      <button disabled={!ready || busy} onClick={() => start(async () => { const r = await redeemPoints(); setMsg(r.ok ? `$${(r.cents / 100).toFixed(2)} added to your credit.` : r.error); router.refresh(); })} className="rounded-full bg-foreground px-4 py-2 text-sm font-semibold text-background disabled:opacity-50">Turn points into credit</button>
      {msg && <p role="status" className="text-sm text-muted">{msg}</p>}
    </div>
  );
}
