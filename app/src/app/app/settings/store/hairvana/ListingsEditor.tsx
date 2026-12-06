"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { fmt } from "@/lib/hairvana/catalog";
import type { ListingRow } from "@/lib/hairvana/store-server";
import { saveListing } from "./actions";

const dollars = (c: number) => (c / 100).toFixed(2);

export default function ListingsEditor({ rows }: { rows: ListingRow[] }) {
  const router = useRouter();
  const [prices, setPrices] = useState<Record<string, string>>(() => Object.fromEntries(rows.map((r) => [r.variantId, dollars(r.listed ?? Math.max(r.suggested ?? 0, r.minimum))])));
  const [msg, setMsg] = useState<Record<string, string>>({});
  const [q, setQ] = useState("");
  const [busy, start] = useTransition();
  const save = (r: ListingRow, active: boolean) => start(async () => {
    const res = await saveListing(r.variantId, prices[r.variantId], active);
    setMsg((m) => ({ ...m, [r.variantId]: res.ok ? (active ? "Listed" : "Taken down") : res.error }));
    if (res.ok) router.refresh();
  });
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = rows.filter((r) => words.every((w) => `${r.brand} ${r.name} ${r.size} ${r.sku}`.toLowerCase().includes(w)));
  if (!rows.length) return <p className="rounded-2xl border border-line bg-surface p-4 text-sm text-muted">Hairvana hasn&apos;t opened any products for online stores yet.</p>;
  return (
    <section className="space-y-3 rounded-2xl border border-line bg-surface p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Products you can sell</h2><input aria-label="Search products" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" className="rounded-xl border border-line bg-background px-3 py-1.5" /></div>
      <ul className="divide-y divide-line">
        {shown.map((r) => {
          const cents = Math.round(Number(prices[r.variantId]) * 100) || 0;
          return (
            <li key={r.variantId} className="flex flex-wrap items-center gap-3 py-3">
              <span className="min-w-48 flex-1"><span className="font-semibold">{r.brand} {r.name}</span>{r.size && <span className="text-muted"> · {r.size}</span>}<span className="block text-xs text-muted">Minimum {fmt(r.minimum)}{r.suggested ? ` · suggested ${fmt(r.suggested)}` : ""} · your cost {fmt(r.wholesale)}</span></span>
              <label className="flex items-center gap-1">$<input aria-label={`Your price for ${r.name}`} inputMode="decimal" value={prices[r.variantId]} onChange={(e) => setPrices({ ...prices, [r.variantId]: e.target.value })} className="w-20 rounded-lg border border-line bg-background px-2 py-1.5" /></label>
              <span className="w-28 text-xs text-muted">{cents >= r.minimum ? <>you make ~{fmt(cents - r.wholesale)}<br />before freight</> : <span className="text-red-700 dark:text-red-300">below minimum</span>}</span>
              {r.active ? <span className="flex gap-2"><button disabled={busy} onClick={() => save(r, true)} className="rounded-full border border-line px-3 py-1.5 font-semibold">Update</button><button disabled={busy} onClick={() => save(r, false)} className="text-xs underline">Take down</button></span>
                : <button disabled={busy || cents < r.minimum} onClick={() => save(r, true)} className="rounded-full bg-foreground px-4 py-1.5 font-semibold text-background disabled:opacity-50">List it</button>}
              {msg[r.variantId] && <p role="status" className="w-full text-xs text-muted">{msg[r.variantId]}</p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
