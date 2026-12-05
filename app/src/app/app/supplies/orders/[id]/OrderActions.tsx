"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { cancelSupplyOrder, payOrder, receiveSupplyOrder } from "../../actions";

export default function OrderActions({ id, status, received }: { id: string; status: string; received: boolean }) {
  const router = useRouter();
  const [msg, setMsg] = useState("");
  const [busy, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-2 print:hidden">
      {status === "awaiting_payment" && <button disabled={busy} onClick={() => start(async () => { const r = await payOrder(id); if (r.ok) window.location.href = r.url; else setMsg(r.error); })} className="rounded-full bg-foreground px-5 py-2 text-sm font-semibold text-background">Pay now</button>}
      {["shipped", "delivered", "ready_for_pickup"].includes(status) && !received && <button disabled={busy} onClick={() => start(async () => { const r = await receiveSupplyOrder(id); setMsg(r.ok ? r.note : r.error); if (r.ok) router.refresh(); })} className="rounded-full bg-foreground px-5 py-2 text-sm font-semibold text-background">It arrived: add to inventory</button>}
      {received && <span className="text-sm text-muted">Added to your inventory.</span>}
      <button onClick={() => window.print()} className="rounded-full border border-line px-4 py-2 text-sm font-semibold">Print invoice</button>
      {["awaiting_payment", "placed"].includes(status) && <button disabled={busy} onClick={() => { if (confirm("Cancel this order?")) start(async () => { const r = await cancelSupplyOrder(id); setMsg(r.ok ? "Cancelled." : r.error); if (r.ok) router.refresh(); }); }} className="rounded-full px-4 py-2 text-sm font-semibold text-red-700 dark:text-red-300">Cancel order</button>}
      {msg && <p role="status" className="w-full text-sm">{msg}</p>}
    </div>
  );
}
