"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CATEGORIES, HAZMAT, margin, money, type ProductInput, type VariantInput } from "@/lib/hairvana/catalog";
import { removeCatalogPhoto, saveProduct, uploadCatalogFile } from "../actions";

type Var = VariantInput & { id: string | null };
const field = "mt-1 w-full rounded-xl border border-line bg-background px-3 py-2";
const cell = "w-full rounded-lg border border-line bg-background px-2 py-1.5 text-sm";
const blank = (): Var => ({ id: null, sku: "", upc: "", size: "", color: "", casePack: "1", weightOz: "", cost: "", wholesale: "", casePrice: "", sale: "", saleStarts: "", saleEnds: "", msrp: "", map: "", active: true });

export default function ProductEditor(p: { id: string | null; canEdit: boolean; seesCost: boolean; brands: { id: string; name: string; house: boolean }[]; initial: ProductInput; variants: Var[]; photos: { id: string; url: string }[]; sdsUrl: string | null }) {
  const router = useRouter();
  const [v, setV] = useState<ProductInput>(p.initial);
  const [vars, setVars] = useState<Var[]>(p.variants.length ? p.variants : [blank()]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const set = <K extends keyof ProductInput>(k: K, val: ProductInput[K]) => setV((x) => ({ ...x, [k]: val }));
  const setVar = (i: number, patch: Partial<Var>) => setVars((xs) => xs.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const ro = !p.canEdit;
  const upload = (kind: "photo" | "sds", file: File) => start(async () => {
    if (!p.id) return setMsg({ ok: false, text: "Save the product first, then add photos." });
    const f = new FormData();
    f.set("productId", p.id); f.set("kind", kind); f.set("file", file);
    const r = await uploadCatalogFile(f);
    setMsg(r.ok ? { ok: true, text: kind === "sds" ? "Safety data sheet saved." : "Photo added." } : { ok: false, text: r.error });
    if (r.ok) router.refresh();
  });
  const chem = ["color", "developer", "lightener", "texture", "sanitation"].includes(v.category);

  return (
    <div className="space-y-5 pb-20">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <h1 className="text-2xl font-semibold">{p.id ? v.name || "Product" : "New product"}</h1>
        {!v.active && <span className="rounded-full bg-background px-3 py-1 text-sm text-muted">Hidden from salons</span>}
      </header>

      <fieldset disabled={ro} className="grid gap-3 rounded-2xl border border-line bg-surface p-4 sm:grid-cols-3">
        <label className="text-sm sm:col-span-2">Name<input className={field} maxLength={160} value={v.name} onChange={(e) => set("name", e.target.value)} placeholder="Bond Repair Shampoo" /></label>
        <label className="text-sm">Brand<select className={field} value={v.brandId} onChange={(e) => set("brandId", e.target.value)}>{p.brands.map((b) => <option key={b.id} value={b.id}>{b.name}{b.house ? " (our brand)" : ""}</option>)}</select></label>
        <label className="text-sm">Category<select className={field} value={v.category} onChange={(e) => set("category", e.target.value)}>{CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select></label>
        <label className="text-sm sm:col-span-2">Shipped by<select className={field} value={v.fulfilledBy ?? "warehouse"} onChange={(e) => set("fulfilledBy", e.target.value as "warehouse" | "vendor")}><option value="warehouse">Our warehouse</option><option value="vendor">The vendor, straight to the salon</option></select></label>
        <label className="text-sm sm:col-span-2">Shipping safety<select className={field} value={v.hazmat} onChange={(e) => set("hazmat", e.target.value)}>{HAZMAT.map((h) => <option key={h.key} value={h.key}>{h.label}</option>)}</select></label>
        <fieldset className="text-sm sm:col-span-3">
          <legend>Where it&rsquo;s sold</legend>
          <div className="mt-1 grid gap-2 sm:grid-cols-3">
            {([["professional", "Back bar", "Salons buy it to use in services"], ["retail", "Retail for salons", "Salons buy it to resell on their shelves"], ["storeDropship", "Store drop-ship", "Salons list it online; we ship it to their client"]] as const).map(([k, l, h]) => (
              <label key={k} className="flex items-start gap-2 rounded-xl border border-line p-2"><input type="checkbox" className="mt-1" checked={v[k]} onChange={(e) => set(k, e.target.checked)} /><span><strong>{l}</strong><span className="block text-xs text-muted">{h}</span></span></label>
            ))}
          </div>
        </fieldset>
        <label className="text-sm sm:col-span-3">Description<textarea className={field} rows={3} maxLength={5000} value={v.description} onChange={(e) => set("description", e.target.value)} /></label>
        <label className="text-sm sm:col-span-3">Ingredients and allergens<textarea className={field} rows={2} maxLength={5000} value={v.ingredients} onChange={(e) => set("ingredients", e.target.value)} /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.active} onChange={(e) => set("active", e.target.checked)} />Active (salons can order it)</label>
      </fieldset>

      <section className="space-y-2">
        <h2 className="font-semibold">Sizes and prices</h2>
        <p className="text-xs text-muted">Prices in dollars. Wholesale is what salons pay before their tier discount. Minimum advertised price is the lowest a salon&rsquo;s online store may show.</p>
        <div className="space-y-3">
          {vars.map((x, i) => {
            const w = money(x.wholesale), c = money(x.cost);
            const m = typeof w === "number" && typeof c === "number" ? margin(c, w) : null;
            return (
              <fieldset key={i} disabled={ro} className={`grid gap-2 rounded-2xl border border-line bg-surface p-3 sm:grid-cols-6 ${x.active ? "" : "opacity-60"}`}>
                <label className="text-xs">SKU<input className={cell} value={x.sku} onChange={(e) => setVar(i, { sku: e.target.value })} /></label>
                <label className="text-xs">Size<input className={cell} value={x.size} onChange={(e) => setVar(i, { size: e.target.value })} placeholder="33.8 oz" /></label>
                <label className="text-xs">Color/shade<input className={cell} value={x.color} onChange={(e) => setVar(i, { color: e.target.value })} /></label>
                <label className="text-xs">UPC<input className={cell} inputMode="numeric" value={x.upc} onChange={(e) => setVar(i, { upc: e.target.value })} /></label>
                <label className="text-xs">Case pack<input className={cell} inputMode="numeric" value={String(x.casePack)} onChange={(e) => setVar(i, { casePack: e.target.value })} /></label>
                <label className="text-xs">Weight (oz)<input className={cell} inputMode="decimal" value={x.weightOz} onChange={(e) => setVar(i, { weightOz: e.target.value })} /></label>
                {p.seesCost && <label className="text-xs">Our cost<input className={cell} inputMode="decimal" value={x.cost} onChange={(e) => setVar(i, { cost: e.target.value })} /></label>}
                <label className="text-xs">Wholesale<input className={cell} inputMode="decimal" value={x.wholesale} onChange={(e) => setVar(i, { wholesale: e.target.value })} /></label>
                <label className="text-xs">Case price<input className={cell} inputMode="decimal" value={x.casePrice} onChange={(e) => setVar(i, { casePrice: e.target.value })} /></label>
                <label className="text-xs">Suggested retail<input className={cell} inputMode="decimal" value={x.msrp} onChange={(e) => setVar(i, { msrp: e.target.value })} /></label>
                <label className="text-xs">Min. market price<input className={cell} inputMode="decimal" value={x.map} onChange={(e) => setVar(i, { map: e.target.value })} /></label>
                <span className="self-end pb-1.5 text-xs text-muted">{p.seesCost ? (m !== null ? `${m}% margin` : "Margin: add our cost") : ""}</span>
                <label className="text-xs">Sale price<input className={cell} inputMode="decimal" value={x.sale} onChange={(e) => setVar(i, { sale: e.target.value })} /></label>
                <label className="text-xs">Sale starts<input type="date" className={cell} value={x.saleStarts} onChange={(e) => setVar(i, { saleStarts: e.target.value })} /></label>
                <label className="text-xs">Sale ends<input type="date" className={cell} value={x.saleEnds} onChange={(e) => setVar(i, { saleEnds: e.target.value })} /></label>
                <label className="flex items-end gap-2 pb-1.5 text-xs"><input type="checkbox" checked={x.active} onChange={(e) => setVar(i, { active: e.target.checked })} />Active</label>
                {!ro && vars.length > 1 && <button type="button" onClick={() => setVars((xs) => xs.filter((_, j) => j !== i))} className="self-end pb-1.5 text-left text-xs font-semibold underline sm:col-span-2">Remove this size</button>}
              </fieldset>
            );
          })}
        </div>
        {!ro && <button type="button" onClick={() => setVars((xs) => [...xs, blank()])} className="rounded-full border border-line px-4 py-2 text-sm font-semibold">Add a size</button>}
      </section>

      <section className="grid gap-3 md:grid-cols-2">
        <div className="space-y-2 rounded-2xl border border-line bg-surface p-4">
          <h2 className="font-semibold">Photos</h2>
          <div className="flex flex-wrap gap-2">
            {p.photos.map((ph) => (
              <figure key={ph.id} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={ph.url} alt="" className="size-20 rounded-lg object-cover" />
                {!ro && <button type="button" aria-label="Remove photo" onClick={() => start(async () => { await removeCatalogPhoto(ph.id); router.refresh(); })} className="absolute -right-1 -top-1 rounded-full bg-foreground px-1.5 text-xs text-background">×</button>}
              </figure>
            ))}
            {!p.photos.length && <p className="text-sm text-muted">No photos yet.</p>}
          </div>
          {!ro && <label className="inline-block cursor-pointer rounded-full border border-line px-3 py-1.5 text-sm font-semibold">Add photo<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload("photo", f); e.target.value = ""; }} /></label>}
        </div>
        <div className="space-y-2 rounded-2xl border border-line bg-surface p-4">
          <h2 className="font-semibold">Safety data sheet</h2>
          {p.sdsUrl ? <a href={p.sdsUrl} target="_blank" rel="noreferrer" className="text-sm font-semibold underline">Open the current SDS (PDF)</a> : <p className={`text-sm ${chem ? "font-semibold text-amber-700 dark:text-amber-300" : "text-muted"}`}>{chem ? "Needed for this kind of product." : "None on file."}</p>}
          {!ro && <label className="inline-block cursor-pointer rounded-full border border-line px-3 py-1.5 text-sm font-semibold">{p.sdsUrl ? "Replace" : "Upload"} PDF<input type="file" accept="application/pdf" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload("sds", f); e.target.value = ""; }} /></label>}
        </div>
      </section>

      {!ro && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-background/95 px-4 py-3 backdrop-blur md:left-56">
          <div className="mx-auto flex max-w-6xl items-center gap-3">
            <button disabled={busy} onClick={() => start(async () => {
              const r = await saveProduct(p.id, v, vars);
              setMsg(r.ok ? { ok: true, text: "Saved." } : { ok: false, text: r.error });
              if (r.ok && !p.id && r.id) router.replace(`/hq/catalog/${r.id}`);
              else if (r.ok) router.refresh();
            })} className="rounded-full bg-foreground px-6 py-2.5 text-sm font-semibold text-background disabled:opacity-50">{busy ? "Saving…" : "Save"}</button>
            {msg && <p role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}>{msg.text}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
