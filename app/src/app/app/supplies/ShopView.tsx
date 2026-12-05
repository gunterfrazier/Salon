"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CATEGORIES, fmt } from "@/lib/hairvana/catalog";
import type { ShopProduct } from "@/lib/hairvana/server";
import { addToCart, readCart } from "./cart-store";

export default function ShopView({ businessId, products, suggestions }: { businessId: string; products: ShopProduct[]; suggestions: { variantId: string; qty: number; product: string }[] }) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [brand, setBrand] = useState("");
  const [count, setCount] = useState(0);
  const [added, setAdded] = useState("");
  useEffect(() => {
    const sync = () => setCount(readCart(businessId).reduce((a, i) => a + i.qty, 0));
    sync();
    window.addEventListener("hv-cart", sync);
    return () => window.removeEventListener("hv-cart", sync);
  }, [businessId]);
  const brands = useMemo(() => [...new Set(products.map((p) => p.brand))].sort(), [products]);
  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return products.filter((p) => (!cat || p.category === cat) && (!brand || p.brand === brand) && words.every((w) => `${p.name} ${p.brand} ${p.sizes.map((s) => s.sku).join(" ")}`.toLowerCase().includes(w)));
  }, [products, q, cat, brand]);
  const nameOf = (variantId: string) => { for (const p of products) { const s = p.sizes.find((x) => x.id === variantId); if (s) return `${p.name} · ${s.label}`; } return ""; };
  const add = (variantId: string, qty: number) => { addToCart(businessId, variantId, qty, nameOf(variantId)); setAdded(nameOf(variantId)); };

  return (
    <div className="space-y-4 pb-20">
      {suggestions.length > 0 && (
        <section className="space-y-2 rounded-2xl border border-line bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">Running low</h2>
            <button onClick={() => { for (const s of suggestions) addToCart(businessId, s.variantId, s.qty, nameOf(s.variantId)); setAdded(`${suggestions.length} reorder items`); }} className="rounded-full bg-foreground px-4 py-1.5 text-sm font-semibold text-background">Add all to cart</button>
          </div>
          <ul className="text-sm">{suggestions.map((s) => <li key={s.variantId} className="flex justify-between gap-2 py-1"><span>{nameOf(s.variantId)} <span className="text-muted">for &ldquo;{s.product}&rdquo;</span></span><span className="tabular-nums">× {s.qty}</span></li>)}</ul>
          <p className="text-xs text-muted">From your inventory: products at or under their minimum that match Hairvana sizes by barcode or SKU, filled up to your maximum.</p>
        </section>
      )}
      <div className="flex flex-wrap gap-2 text-sm">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search products or SKU" aria-label="Search products" className="min-w-48 flex-1 rounded-xl border border-line bg-surface px-3 py-2" />
        <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category" className="rounded-xl border border-line bg-surface px-3 py-2"><option value="">All categories</option>{CATEGORIES.filter((c) => products.some((p) => p.category === c.key)).map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select>
        <select value={brand} onChange={(e) => setBrand(e.target.value)} aria-label="Brand" className="rounded-xl border border-line bg-surface px-3 py-2"><option value="">All brands</option>{brands.map((b) => <option key={b} value={b}>{b}</option>)}</select>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((p) => <ProductCard key={p.id} p={p} onAdd={add} />)}
      </ul>
      {!shown.length && <p className="text-sm text-muted">Nothing matches.</p>}
      {count > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-background/95 px-4 py-3 backdrop-blur">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 text-sm">
            <span>{added ? <>Added <strong>{added}</strong>. </> : null}{count} item{count === 1 ? "" : "s"} in your cart</span>
            <Link href="/app/supplies/cart" className="rounded-full bg-foreground px-5 py-2 font-semibold text-background">Review cart</Link>
          </div>
        </div>
      )}
    </div>
  );
}

function ProductCard({ p, onAdd }: { p: ShopProduct; onAdd: (variantId: string, qty: number) => void }) {
  const [size, setSize] = useState(p.sizes[0].id);
  const [qty, setQty] = useState(1);
  const s = p.sizes.find((x) => x.id === size) ?? p.sizes[0];
  return (
    <li className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-3">
      <div className="flex gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {p.photo ? <img src={p.photo} alt="" className="size-20 shrink-0 rounded-xl object-cover" /> : <span className="size-20 shrink-0 rounded-xl bg-background" aria-hidden />}
        <div className="min-w-0">
          <p className="text-xs text-muted">{p.brand}</p>
          <p className="font-semibold leading-snug">{p.name}</p>
          <p className="text-xs text-muted">{[p.professional && "Back bar", p.retail && "Retail"].filter(Boolean).join(" · ")}{p.hazmat === "ground_only" ? " · ships by ground" : ""}{p.sds ? <> · <a className="underline" href={p.sds} target="_blank" rel="noreferrer">SDS</a></> : null}</p>
        </div>
      </div>
      {p.sizes.length > 1 && <select aria-label="Size" value={size} onChange={(e) => setSize(e.target.value)} className="rounded-xl border border-line bg-background px-3 py-1.5 text-sm">{p.sizes.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>}
      <div className="mt-auto flex items-end justify-between gap-2">
        <div className="text-sm">
          <span className="text-lg font-semibold tabular-nums">{fmt(s.price)}</span>
          {s.onSale && <span className="ml-1 rounded-full bg-red-600/15 px-1.5 text-xs font-semibold">Sale</span>}
          {s.price < s.wholesale && !s.onSale && <span className="ml-1 text-xs text-muted line-through">{fmt(s.wholesale)}</span>}
          <span className="block text-xs text-muted">{p.sizes.length === 1 ? `${s.label} · ` : ""}{s.msrp ? `retail ${fmt(s.msrp)}` : ""}{s.casePrice && s.casePrice < s.price ? ` · ${fmt(s.casePrice)} each by the case of ${s.casePack}` : ""}</span>
        </div>
        <span className="flex items-center gap-1">
          <input aria-label="Quantity" type="number" min={1} max={999} value={qty} onChange={(e) => setQty(Math.max(1, Math.min(999, Number(e.target.value) || 1)))} className="w-14 rounded-lg border border-line bg-background px-2 py-1.5 text-sm" />
          <button onClick={() => { onAdd(s.id, qty); setQty(1); }} className="rounded-full bg-foreground px-3 py-1.5 text-sm font-semibold text-background">Add</button>
        </span>
      </div>
    </li>
  );
}
