"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { advanceAppointment } from "../calendar/actions";

/** "Check in" right from the Front desk schedule. */
export function CheckInButton({ id, label }: { id: string; label: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  return (
    <>
      <button type="button" disabled={pending} aria-label={`Check in · ${label}`} className="staff-control"
        onClick={() => start(async () => { const r = await advanceAppointment(id, "checked_in"); if (r.ok) router.refresh(); else setErr(r.error); })}>
        {pending ? "Checking in…" : "Check in"}
      </button>
      {err && <span role="alert" className="w-full text-sm font-semibold">{err}</span>}
    </>
  );
}

/** Switch the checkout panel between visits waiting to pay and a walk-up sale. */
export function CheckoutTabs({ visits, pos, ready }: { visits: React.ReactNode; pos: React.ReactNode; ready: number }) {
  const [tab, setTab] = useState<"visits" | "pos">(ready > 0 ? "visits" : "pos");
  const tabCls = (on: boolean) => `rounded-full px-4 py-2 text-sm font-semibold ${on ? "bg-foreground text-background" : "border border-line"}`;
  return (
    <div className="space-y-3">
      <div role="tablist" aria-label="Checkout" className="flex flex-wrap gap-2">
        <button role="tab" aria-selected={tab === "visits"} onClick={() => setTab("visits")} className={tabCls(tab === "visits")}>Visits to check out{ready ? ` (${ready})` : ""}</button>
        <button role="tab" aria-selected={tab === "pos"} onClick={() => setTab("pos")} className={tabCls(tab === "pos")}>Sell products &amp; gift cards</button>
      </div>
      <div role="tabpanel">{tab === "visits" ? visits : pos}</div>
    </div>
  );
}
