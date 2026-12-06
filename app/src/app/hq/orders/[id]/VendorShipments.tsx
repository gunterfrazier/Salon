"use client";

import { useState, useTransition } from "react";
import { resendVendorLink } from "../actions";

type Row = { id: string; status: string; carrier: string; tracking: string; dueBy: string | null; shippedAt: string | null; note: string; vendor: string; email: string };

/** The parts of an order vendors ship themselves, with their tracking. */
export default function VendorShipments({ rows, canSend, today }: { rows: Row[]; canSend: boolean; today: string }) {
  const [msg, setMsg] = useState<Record<string, string>>({});
  const [busy, start] = useTransition();
  const resend = (id: string) => start(async () => {
    const r = await resendVendorLink(id);
    setMsg((m) => ({ ...m, [id]: r.ok ? (r.emailed ? "Sent a new link." : `New link (no email set up): ${r.link}`) : r.error }));
  });
  return (
    <section className="rounded-2xl border border-line bg-surface p-3 text-sm">
      <h2 className="font-semibold">Shipped by vendors</h2>
      <ul className="mt-1 divide-y divide-line">
        {rows.map((r) => {
          const late = r.status === "sent" && r.dueBy && r.dueBy < today;
          return (
            <li key={r.id} className="py-2">
              <p><strong>{r.vendor}</strong> · {r.status === "shipped" ? <>shipped, {r.carrier.toUpperCase()} {r.tracking}</> : r.status === "cancelled" ? "cancelled" : <span className={late ? "font-semibold text-red-700 dark:text-red-300" : ""}>waiting{r.dueBy ? `, due ${r.dueBy}` : ""}{late ? " (late)" : ""}</span>}</p>
              {r.note && <p className="text-xs text-muted">Vendor note: {r.note}</p>}
              {canSend && r.status === "sent" && <button disabled={busy} onClick={() => resend(r.id)} className="mt-1 text-xs font-semibold underline">Resend link{r.email ? ` to ${r.email}` : ""}</button>}
              {msg[r.id] && <p className="break-all text-xs text-muted" role="status">{msg[r.id]}</p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
