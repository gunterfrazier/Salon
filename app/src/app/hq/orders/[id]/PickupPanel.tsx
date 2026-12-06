"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { putInLocker } from "../../warehouse/kiosk/actions";

/** For orders waiting for pickup: the pickup code and which locker it's in. */
export default function PickupPanel({ orderId, code, lockerId, lockers, canEdit }: { orderId: string; code: string | null; lockerId: string | null; lockers: { id: string; label: string; free: boolean }[]; canEdit: boolean }) {
  const router = useRouter();
  const [msg, setMsg] = useState("");
  const [busy, start] = useTransition();
  return (
    <section className="space-y-2 rounded-2xl border border-line bg-surface p-3 text-sm">
      <h2 className="font-semibold">Pickup</h2>
      <p>Pickup code: <span className="font-mono text-lg font-semibold tracking-widest">{code ?? "—"}</span></p>
      {canEdit && lockers.length > 0 && (
        <label className="block">Locker
          <select disabled={busy} value={lockerId ?? ""} onChange={(e) => start(async () => { const r = await putInLocker(orderId, e.target.value || null); setMsg(r.ok ? "" : r.error); router.refresh(); })} className="mt-1 w-full rounded-xl border border-line bg-background px-3 py-2">
            <option value="">At the counter (no locker)</option>
            {lockers.filter((l) => l.free || l.id === lockerId).map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
          </select>
        </label>
      )}
      {msg && <p role="alert" className="text-red-700 dark:text-red-300">{msg}</p>}
    </section>
  );
}
