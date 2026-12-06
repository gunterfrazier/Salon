"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { RETURN_REASONS } from "@/lib/hairvana/delivery";
import { reportProblem } from "../../../return-actions";

const field = "mt-1 w-full rounded-xl border border-line bg-background px-3 py-2";

export default function ReportForm({ orderId, lines }: { orderId: string; lines: { id: string; sku: string; name: string; qty: number }[] }) {
  const router = useRouter();
  const [qty, setQty] = useState<Record<string, number>>({});
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const [busy, start] = useTransition();
  const picked = Object.entries(qty).filter(([, n]) => n > 0).map(([orderLineId, n]) => ({ orderLineId, qty: n }));
  const needsBack = RETURN_REASONS.find((r) => r.key === reason)?.sendBack;
  return (
    <form className="space-y-4 text-sm" onSubmit={(e) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      f.set("orderId", orderId); f.set("lines", JSON.stringify(picked)); f.set("reason", reason);
      start(async () => { setErr(""); const r = await reportProblem(f); if (!r.ok) return setErr(r.error); router.push(`/app/supplies/orders/${orderId}?reported=1`); });
    }}>
      <fieldset className="rounded-2xl border border-line bg-surface p-4">
        <legend className="px-1 font-semibold">Which items?</legend>
        <ul className="divide-y divide-line">
          {lines.map((l) => (
            <li key={l.id} className="flex items-center gap-3 py-2">
              <span className="flex-1">{l.name}<span className="block text-xs text-muted">{l.sku} · you got {l.qty}</span></span>
              <label className="sr-only" htmlFor={`q-${l.id}`}>How many of {l.name}</label>
              <input id={`q-${l.id}`} type="number" min={0} max={l.qty} value={qty[l.id] ?? 0} onChange={(e) => setQty({ ...qty, [l.id]: Math.max(0, Math.min(l.qty, Number(e.target.value) || 0)) })} className="w-16 rounded-lg border border-line bg-background px-2 py-1.5" />
            </li>
          ))}
        </ul>
      </fieldset>
      <fieldset className="space-y-1.5 rounded-2xl border border-line bg-surface p-4">
        <legend className="px-1 font-semibold">What went wrong?</legend>
        {RETURN_REASONS.map((r) => <label key={r.key} className="flex items-center gap-2"><input type="radio" name="r" checked={reason === r.key} onChange={() => setReason(r.key)} />{r.label}</label>)}
        {reason && <p className="pt-1 text-xs text-muted">{needsBack ? "If we need it back, we'll email you a free return label." : "No need to send it back. A photo helps us sort it out fast."}</p>}
      </fieldset>
      <label className="block">Photo (optional)<input name="photo" type="file" accept="image/*" capture="environment" className={field} /></label>
      <label className="block">Anything else we should know?<textarea name="note" rows={3} maxLength={1000} className={field} /></label>
      {err && <p role="alert" className="text-red-700 dark:text-red-300">{err}</p>}
      <button disabled={busy || !picked.length || !reason} className="rounded-full bg-foreground px-5 py-2.5 font-semibold text-background disabled:opacity-50">{busy ? "Sending…" : "Send to Hairvana"}</button>
    </form>
  );
}
