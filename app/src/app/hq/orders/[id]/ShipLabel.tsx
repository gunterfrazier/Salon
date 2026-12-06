"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { fmt } from "@/lib/hairvana/catalog";
import type { Rate } from "@/lib/hairvana/easypost";
import { buyOrderLabel, orderRates } from "../../warehouse/actions";

/** Live carrier rates for the box, then buy the cheapest or fastest label. */
export default function ShipLabel({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [rates, setRates] = useState<{ shipmentId: string; rates: Rate[]; groundOnly: boolean; ounces: number } | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, start] = useTransition();
  return (
    <div className="space-y-2 border-t border-line pt-3">
      {!rates ? (
        <button disabled={busy} onClick={() => start(async () => { setMsg(""); const r = await orderRates(orderId); if (!r.ok) return setMsg(r.error); setRates(r); })} className="rounded-full border border-line px-4 py-2 font-semibold">{busy ? "Getting rates…" : "Get shipping label rates"}</button>
      ) : (
        <>
          <p className="text-xs text-muted">{Math.round(rates.ounces)} oz{rates.groundOnly ? " · ground only (aerosols or flammables)" : ""}</p>
          <ul className="space-y-1">
            {rates.rates.slice(0, 8).map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2">
                <span>{r.carrier} {r.service.replace(/([a-z])([A-Z])/g, "$1 $2")}{r.days ? <span className="text-xs text-muted"> · {r.days} day{r.days === 1 ? "" : "s"}</span> : null}</span>
                <button disabled={busy} onClick={() => start(async () => { const x = await buyOrderLabel(orderId, rates.shipmentId, r.id); setMsg(x.ok ? x.note ?? "Bought." : x.error); if (x.ok) router.refresh(); })} className="rounded-full bg-foreground px-3 py-1 text-xs font-semibold text-background">Buy {fmt(r.cents)}</button>
              </li>
            ))}
            {!rates.rates.length && <li className="text-muted">No rates came back for this package.</li>}
          </ul>
        </>
      )}
      {msg && <p role="status">{msg}</p>}
    </div>
  );
}
