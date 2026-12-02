"use client";

import { useMemo, useState } from "react";

type P = { id: string; label: string; priced: boolean; hasCode: boolean; retail: boolean; listed: boolean };
const btn = "rounded-lg border border-line px-3 py-2 text-sm font-semibold hover:bg-background disabled:opacity-60";

export default function LabelsView({ formats, products }: { formats: { key: string; label: string; hint: string }[]; products: P[] }) {
  const [format, setFormat] = useState("sheet30");
  const [price, setPrice] = useState(true);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Record<string, number>>({});
  const shown = useMemo(() => (q.trim() ? products.filter((p) => p.label.toLowerCase().includes(q.toLowerCase())) : products).slice(0, 200), [products, q]);
  const ids = Object.keys(picked);
  const pickAll = (list: P[]) => setPicked((cur) => ({ ...Object.fromEntries(list.map((p) => [p.id, cur[p.id] ?? 1])), ...cur }));
  const href = `/app/inventory/labels/print?format=${format}&price=${price ? 1 : 0}&ids=${ids.join(",")}&copies=${ids.filter((id) => picked[id] > 1).map((id) => `${id}:${picked[id]}`).join(",")}`;

  return (
    <div className="space-y-4">
      <fieldset className="space-y-2 rounded-2xl border border-line bg-surface p-4">
        <legend className="px-1 font-semibold">Format</legend>
        {formats.map((f) => (
          <label key={f.key} className="flex items-start gap-3 text-sm">
            <input type="radio" name="format" checked={format === f.key} onChange={() => setFormat(f.key)} className="mt-1 size-4" />
            <span><span className="font-semibold">{f.label}</span><span className="block text-muted">{f.hint}</span></span>
          </label>
        ))}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={price} onChange={(e) => setPrice(e.target.checked)} className="size-4" /> Show the price</label>
      </fieldset>

      <section aria-labelledby="pick-h" className="space-y-2 rounded-2xl border border-line bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="pick-h" className="font-semibold">Products ({ids.length} chosen)</h2>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => pickAll(products.filter((p) => p.listed))} className={btn}>Everything in the online shop</button>
            <button type="button" onClick={() => pickAll(products.filter((p) => p.retail && p.priced))} className={btn}>All priced retail</button>
            {ids.length > 0 && <button type="button" onClick={() => setPicked({})} className="text-sm underline">Clear</button>}
          </div>
        </div>
        <label className="block"><span className="sr-only">Find a product</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a product…" className="w-full rounded-lg border border-line bg-background px-3 py-2" />
        </label>
        <ul className="max-h-96 divide-y divide-line overflow-y-auto">
          {shown.map((p) => {
            const on = p.id in picked;
            return (
              <li key={p.id} className="flex items-center gap-3 py-2 text-sm">
                <input type="checkbox" checked={on} aria-label={p.label} onChange={(e) => setPicked((cur) => { const n = { ...cur }; if (e.target.checked) n[p.id] = 1; else delete n[p.id]; return n; })} className="size-4" />
                <span className="min-w-0 flex-1">{p.label}{!p.hasCode && <span className="text-muted"> · no barcode or SKU</span>}{!p.priced && <span className="text-muted"> · no price</span>}</span>
                {on && (
                  <label className="flex items-center gap-1 text-xs">Copies
                    <input type="number" min={1} max={100} value={picked[p.id]} onChange={(e) => setPicked({ ...picked, [p.id]: Math.max(1, Math.min(100, Number(e.target.value) || 1)) })} className="w-16 rounded-lg border border-line bg-background px-2 py-1" />
                  </label>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <div className="flex flex-wrap gap-2">
        {ids.length > 0 ? <a href={href} className="rounded-lg bg-foreground px-4 py-2.5 font-semibold text-background">Preview and print</a> : <span className="text-sm text-muted">Choose at least one product.</span>}
      </div>
    </div>
  );
}
