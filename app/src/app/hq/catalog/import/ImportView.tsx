"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { fmt, money, parseImport } from "@/lib/hairvana/catalog";
import { importCatalog } from "../actions";

export default function ImportView() {
  const router = useRouter();
  const [csv, setCsv] = useState("");
  const [def, setDef] = useState({ professional: true, retail: false });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const parsed = useMemo(() => (csv.trim() ? parseImport(csv) : null), [csv]);
  const good = parsed?.rows.filter((r) => !r.error).length ?? 0;
  const cents = (s: unknown) => { const m = money(s); return typeof m === "number" ? fmt(m) : "—"; };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="cursor-pointer rounded-full bg-foreground px-4 py-2 text-sm font-semibold text-background">Choose a CSV file<input type="file" accept=".csv,text/csv" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setCsv(await f.text()); setMsg(null); }} /></label>
        <span className="text-sm text-muted">or paste it below</span>
      </div>
      <textarea aria-label="CSV" rows={5} value={csv} onChange={(e) => setCsv(e.target.value)} className="w-full rounded-xl border border-line bg-surface px-3 py-2 font-mono text-xs" placeholder={"Brand,Product,SKU,Size,Wholesale,MSRP\nHairvana,Bond Repair Shampoo,HV-BR-33,33.8 oz,18.00,36.00"} />
      {parsed && parsed.missing.length > 0 && <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-300">Missing columns: {parsed.missing.join(", ")}.</p>}
      {parsed && !parsed.missing.length && (
        <>
          <div className="flex flex-wrap items-center gap-4 text-sm">
            <span><strong>{good}</strong> ready{parsed.rows.length - good ? <>, <strong className="text-red-700 dark:text-red-300">{parsed.rows.length - good}</strong> with problems (skipped)</> : ""}</span>
            <span className="text-muted">New products are sold as:</span>
            <label className="flex items-center gap-1"><input type="checkbox" checked={def.professional} onChange={(e) => setDef({ ...def, professional: e.target.checked })} />Back bar</label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={def.retail} onChange={(e) => setDef({ ...def, retail: e.target.checked })} />Retail</label>
          </div>
          <div className="max-h-96 overflow-auto rounded-2xl border border-line bg-surface">
            <table className="w-full min-w-[44rem] text-sm">
              <thead className="sticky top-0 bg-surface text-left text-xs text-muted"><tr className="border-b border-line"><th className="p-2">Line</th><th className="p-2">Brand</th><th className="p-2">Product</th><th className="p-2">SKU</th><th className="p-2">Size</th><th className="p-2 text-right">Wholesale</th><th className="p-2 text-right">MSRP</th><th className="p-2">Problem</th></tr></thead>
              <tbody>{parsed.rows.slice(0, 500).map((r) => <tr key={r.line} className={`border-b border-line last:border-0 ${r.error ? "bg-red-600/10" : ""}`}><td className="p-2 tabular-nums">{r.line}</td><td className="p-2">{r.brand}</td><td className="p-2">{r.product}</td><td className="p-2 font-mono text-xs">{String(r.variant.sku ?? "")}</td><td className="p-2">{String(r.variant.size ?? "")}</td><td className="p-2 text-right tabular-nums">{cents(r.variant.wholesale)}</td><td className="p-2 text-right tabular-nums">{cents(r.variant.msrp)}</td><td className="p-2 text-xs text-red-700 dark:text-red-300">{r.error ?? ""}</td></tr>)}</tbody>
            </table>
          </div>
          <button disabled={busy || !good} onClick={() => start(async () => { const r = await importCatalog(csv, def); setMsg(r.ok ? { ok: true, text: r.note ?? "Imported." } : { ok: false, text: r.error }); if (r.ok) { setCsv(""); router.refresh(); } })} className="rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background disabled:opacity-50">{busy ? "Importing…" : `Import ${good} line${good === 1 ? "" : "s"}`}</button>
        </>
      )}
      {msg && <p role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}>{msg.text}</p>}
    </div>
  );
}
