"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveTier } from "../actions";

type T = { id: string | null; name: string; pct: string; isDefault?: boolean; salons?: number };

export default function TiersEditor({ tiers, canEdit }: { tiers: T[]; canEdit: boolean }) {
  const router = useRouter();
  const [rows, setRows] = useState<T[]>(tiers);
  const [msg, setMsg] = useState("");
  const [busy, start] = useTransition();
  return (
    <div className="space-y-3">
      <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
        {rows.map((t, i) => (
          <li key={t.id ?? `new${i}`} className="flex flex-wrap items-end gap-2 p-3 text-sm">
            <label className="flex-1">Name<input disabled={!canEdit} className="mt-1 w-full rounded-xl border border-line bg-background px-3 py-2" value={t.name} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} /></label>
            <label className="w-28">% off<input disabled={!canEdit} inputMode="decimal" className="mt-1 w-full rounded-xl border border-line bg-background px-3 py-2" value={t.pct} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, pct: e.target.value } : x)))} /></label>
            <span className="pb-2 text-xs text-muted">{t.isDefault ? "Default · " : ""}{t.salons ?? 0} salons</span>
            {canEdit && <button disabled={busy} onClick={() => start(async () => { const r = await saveTier(t.id, t.name, t.pct); setMsg(r.ok ? "Saved." : r.error); if (r.ok) router.refresh(); })} className="rounded-full border border-line px-3 py-2 font-semibold">Save</button>}
          </li>
        ))}
      </ul>
      {canEdit && <button onClick={() => setRows([...rows, { id: null, name: "", pct: "0" }])} className="rounded-full border border-line px-4 py-2 text-sm font-semibold">New tier</button>}
      {msg && <p role="status" className="text-sm">{msg}</p>}
    </div>
  );
}
