"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createPo } from "../actions";

export default function NewPo({ vendorId, vendors, lines = [], label }: { vendorId?: string; vendors?: { id: string; name: string }[]; lines?: { variantId: string; qty: number; cost: number }[]; label: string }) {
  const router = useRouter();
  const [vid, setVid] = useState(vendorId ?? vendors?.[0]?.id ?? "");
  const [err, setErr] = useState("");
  const [busy, start] = useTransition();
  return (
    <span className="inline-flex flex-wrap items-center gap-2 text-sm">
      {vendors && <select aria-label="Vendor" value={vid} onChange={(e) => setVid(e.target.value)} className="rounded-xl border border-line bg-surface px-3 py-2">{vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>}
      <button disabled={busy || !vid} onClick={() => start(async () => { const r = await createPo(vid, lines); if (!r.ok) return setErr(r.error); router.push(`/hq/warehouse/pos/${r.id}`); })} className="rounded-full bg-foreground px-4 py-2 font-semibold text-background disabled:opacity-50">{label}</button>
      {err && <span role="alert" className="text-red-700 dark:text-red-300">{err}</span>}
    </span>
  );
}
