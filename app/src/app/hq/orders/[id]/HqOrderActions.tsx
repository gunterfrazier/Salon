"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { orderStatus } from "@/lib/hairvana/orders";
import { advanceOrder, saveOrderNote, setOrderPayment } from "../actions";

const field = "mt-1 w-full rounded-xl border border-line bg-background px-3 py-2";

export default function HqOrderActions(p: { id: string; steps: string[]; fulfillment: string; canPay: boolean; paymentMethod: string; paymentStatus: string; note: string }) {
  const router = useRouter();
  const [carrier, setCarrier] = useState("usps");
  const [tracking, setTracking] = useState("");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState(p.note);
  const [msg, setMsg] = useState("");
  const [busy, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, ok: string) => start(async () => { const r = await fn(); setMsg(r.ok ? ok : r.error ?? "Something went wrong."); if (r.ok) router.refresh(); });
  return (
    <section className="space-y-3 rounded-2xl border border-line bg-surface p-3">
      {p.steps.includes("shipped") && p.fulfillment === "ship" && (
        <div className="grid grid-cols-3 gap-2">
          <label className="col-span-1">Carrier<select className={field} value={carrier} onChange={(e) => setCarrier(e.target.value)}><option value="usps">USPS</option><option value="ups">UPS</option><option value="fedex">FedEx</option><option value="other">Other</option></select></label>
          <label className="col-span-2">Tracking number<input className={field} value={tracking} onChange={(e) => setTracking(e.target.value)} /></label>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {p.steps.filter((s) => s !== "cancelled").map((s) => (
          <button key={s} disabled={busy || (s === "shipped" && p.fulfillment === "ship" && !tracking.trim())} onClick={() => run(() => advanceOrder(p.id, s, { carrier, tracking }), `Marked ${orderStatus(s).hq.toLowerCase()}.`)} className="rounded-full bg-foreground px-4 py-2 font-semibold text-background disabled:opacity-50">{s === "processing" ? "Start packing" : s === "shipped" ? (p.fulfillment === "delivery" ? "Out for delivery" : "Mark shipped") : s === "ready_for_pickup" ? "Ready for pickup" : s === "delivered" ? (p.fulfillment === "pickup" ? "Picked up" : "Delivered") : orderStatus(s).hq}</button>
        ))}
      </div>
      {p.steps.includes("cancelled") && (
        <details className="text-sm"><summary className="cursor-pointer text-red-700 dark:text-red-300">Cancel this order</summary>
          <input className={field} placeholder="Reason (the salon sees this)" value={reason} onChange={(e) => setReason(e.target.value)} />
          <button disabled={busy} onClick={() => { if (confirm("Cancel this order?")) run(() => advanceOrder(p.id, "cancelled", { note: reason }), "Cancelled."); }} className="mt-2 rounded-full border border-line px-4 py-1.5 font-semibold">Cancel order</button>
        </details>
      )}
      {p.canPay && p.paymentMethod === "terms" && p.paymentStatus === "invoiced" && <button disabled={busy} onClick={() => { const n = prompt("How was it paid? (e.g. Check #1042)") ?? ""; run(() => setOrderPayment(p.id, "paid", n), "Marked paid."); }} className="rounded-full border border-line px-4 py-2 font-semibold">Mark paid</button>}
      {p.canPay && p.paymentStatus === "paid" && <button disabled={busy} onClick={() => { const n = prompt("Refund note (refund the money in Stripe or by check first)") ?? ""; if (n) run(() => setOrderPayment(p.id, "refunded", n), "Marked refunded."); }} className="rounded-full border border-line px-4 py-2 font-semibold">Mark refunded</button>}
      <label className="block">HQ note (salon doesn&rsquo;t see it)<textarea className={field} rows={2} value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => note !== p.note && run(() => saveOrderNote(p.id, note), "Note saved.")} /></label>
      {msg && <p role="status">{msg}</p>}
    </section>
  );
}
