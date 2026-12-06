"use client";

/* eslint-disable @next/next/no-img-element -- Hairvana product photos from storage */
import { useEffect, useState, useTransition } from "react";
import { money } from "@/lib/format";
import type { DirectProduct } from "@/lib/hairvana/store-server";
import { US_STATES } from "@/lib/store/checkout";
import { placeDirectOrder } from "./direct-actions";

const input = "w-full rounded-lg border border-line bg-background px-3 py-2.5 text-base";

/** Products shipped to the client by Hairvana: their own bag and card checkout. */
export default function DirectShop({ slug, salon, products, shipCents, freeOverCents, done }: { slug: string; salon: string; products: DirectProduct[]; shipCents: number; freeOverCents: number; done: { state: string; code?: string; email?: string } | null }) {
  const key = `chairvana-direct-${slug}`;
  const [bag, setBag] = useState<Record<string, number>>({});
  const [who, setWho] = useState({ name: "", email: "", phone: "" });
  const [addr, setAddr] = useState({ line1: "", line2: "", city: "", state: "", postal_code: "", country: "US" });
  const [err, setErr] = useState("");
  const [busy, start] = useTransition();
  useEffect(() => {
    const restore = () => {
      try {
        if (done?.state === "paid") { sessionStorage.removeItem(key); return; }
        const saved = JSON.parse(sessionStorage.getItem(key) ?? "null") as Record<string, number> | null;
        if (saved) setBag(Object.fromEntries(Object.entries(saved).filter(([id]) => products.some((p) => p.variantId === id && p.inStock))));
      } catch { /* works without storage */ }
    };
    restore();
  }, [key, products, done]);
  const set = (id: string, n: number) => setBag((b) => {
    const next = { ...b };
    if (n <= 0) delete next[id]; else next[id] = Math.min(n, 20);
    try { sessionStorage.setItem(key, JSON.stringify(next)); } catch { /* fine */ }
    return next;
  });
  const lines = products.filter((p) => bag[p.variantId]);
  const subtotal = lines.reduce((a, p) => a + p.priceCents * bag[p.variantId], 0);
  const shipping = freeOverCents > 0 && subtotal >= freeOverCents ? 0 : shipCents;
  if (!products.length && !done) return null;
  const checkout = () => start(async () => {
    setErr("");
    const r = await placeDirectOrder(slug, { cart: lines.map((p) => ({ variantId: p.variantId, qty: bag[p.variantId] })), ...who, address: addr });
    if (!r.ok) return setErr(r.error);
    window.location.href = r.url;
  });

  return (
    <section id="ships-direct" aria-labelledby="direct-heading" className="scroll-mt-4 space-y-4">
      {done?.state === "paid" && <p role="status" className="rounded-2xl border border-line bg-surface p-4">Thank you! Your order <span className="font-mono font-semibold">{done.code}</span> is paid. We&apos;ll email {done.email ?? "you"} tracking when it ships.</p>}
      {done?.state === "open" && <p role="status" className="rounded-2xl border border-line bg-surface p-4">Your payment is still processing. We&apos;ll email you once it&apos;s confirmed.</p>}
      {products.length > 0 && <>
        <div>
          <h2 id="direct-heading" className="font-display text-2xl">Shipped to your door</h2>
          <p className="text-sm text-muted">Professional products {salon} recommends, shipped by our partner Hairvana. {freeOverCents ? `Free shipping over ${money(freeOverCents)}.` : ""}</p>
        </div>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((p) => (
            <li key={p.variantId} className="flex flex-col overflow-hidden rounded-2xl border border-line bg-surface">
              {p.photo ? <img src={p.photo} alt={`${p.brand} ${p.name}`} loading="lazy" className="aspect-[4/3] w-full bg-background object-contain" /> : <div className="grid min-h-24 place-items-center bg-background text-sm text-muted">Photo unavailable</div>}
              <div className="flex flex-1 flex-col space-y-2 p-4">
                <p className="text-xs font-semibold text-muted">{p.brand}</p>
                <h3 className="font-semibold">{p.name}{p.size ? ` · ${p.size}` : ""}</h3>
                {p.description && <p className="line-clamp-3 text-sm text-muted">{p.description}</p>}
                <p className="mt-auto pt-1 text-sm"><span className="font-semibold tabular-nums">{money(p.priceCents)}</span> · <span className="text-muted">{p.inStock ? "Ships in 1–2 days" : "Out of stock"}</span></p>
                {p.inStock && (bag[p.variantId] ? (
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => set(p.variantId, bag[p.variantId] - 1)} aria-label={`One fewer ${p.name}`} className="size-11 rounded-lg border border-line">−</button>
                    <span aria-live="polite" className="w-6 text-center tabular-nums">{bag[p.variantId]}</span>
                    <button type="button" onClick={() => set(p.variantId, bag[p.variantId] + 1)} aria-label={`One more ${p.name}`} className="size-11 rounded-lg border border-line">+</button>
                  </div>
                ) : <button type="button" onClick={() => set(p.variantId, 1)} className="booking-continue min-h-11 self-start rounded-xl px-4 text-sm font-semibold">Add to order</button>)}
              </div>
            </li>
          ))}
        </ul>
      </>}
      {lines.length > 0 && (
        <form className="space-y-4 rounded-2xl border border-line bg-surface p-4 sm:p-6" onSubmit={(e) => { e.preventDefault(); checkout(); }}>
          <h3 className="font-display text-xl">Ship to me</h3>
          <ul className="divide-y divide-line text-sm">
            {lines.map((p) => <li key={p.variantId} className="flex justify-between gap-3 py-2"><span>{bag[p.variantId]} × {p.brand} {p.name}</span><span className="tabular-nums">{money(p.priceCents * bag[p.variantId])}</span></li>)}
            <li className="flex justify-between py-2"><span>Shipping</span><span className="tabular-nums">{shipping ? money(shipping) : "Free"}</span></li>
            <li className="flex justify-between py-2 font-semibold"><span>Total before tax</span><span className="tabular-nums">{money(subtotal + shipping)}</span></li>
          </ul>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm sm:col-span-2">Name<input required className={input} autoComplete="name" value={who.name} onChange={(e) => setWho({ ...who, name: e.target.value })} /></label>
            <label className="text-sm">Email<input required type="email" className={input} autoComplete="email" value={who.email} onChange={(e) => setWho({ ...who, email: e.target.value })} /></label>
            <label className="text-sm">Phone (optional)<input type="tel" className={input} autoComplete="tel" value={who.phone} onChange={(e) => setWho({ ...who, phone: e.target.value })} /></label>
            <label className="text-sm sm:col-span-2">Street<input required className={input} autoComplete="address-line1" value={addr.line1} onChange={(e) => setAddr({ ...addr, line1: e.target.value })} /></label>
            <label className="text-sm sm:col-span-2">Apt or suite (optional)<input className={input} autoComplete="address-line2" value={addr.line2} onChange={(e) => setAddr({ ...addr, line2: e.target.value })} /></label>
            <label className="text-sm">City<input required className={input} autoComplete="address-level2" value={addr.city} onChange={(e) => setAddr({ ...addr, city: e.target.value })} /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-sm">State<select required className={input} value={addr.state} onChange={(e) => setAddr({ ...addr, state: e.target.value })}><option value="">—</option>{US_STATES.map((s) => <option key={s}>{s}</option>)}</select></label>
              <label className="text-sm">ZIP<input required inputMode="numeric" className={input} autoComplete="postal-code" value={addr.postal_code} onChange={(e) => setAddr({ ...addr, postal_code: e.target.value })} /></label>
            </div>
          </div>
          {err && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{err}</p>}
          <p className="text-xs text-muted">Sales tax is added at payment. You&apos;ll pay Hairvana, our shipping partner; your statement shows Hairvana.</p>
          <button disabled={busy} className="booking-continue min-h-11 rounded-xl px-5 font-semibold disabled:opacity-60">{busy ? "Opening payment…" : "Continue to payment"}</button>
        </form>
      )}
    </section>
  );
}
