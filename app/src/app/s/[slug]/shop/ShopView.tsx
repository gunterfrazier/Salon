"use client";

import { useMemo, useState, useTransition } from "react";
import { money } from "@/lib/format";
import { placeOrder } from "./actions";

type Product = { id: string; name: string; brand: string; variant: string | null; group: string | null; priceCents: number; available: number; photo: string | null; stock: { label: string; canBuy: boolean } };

const input = "w-full rounded-lg border border-line bg-background px-3 py-2.5 text-base";

export default function ShopView({ slug, salon, source, products }: { slug: string; salon: string; source: string | null; products: Product[] }) {
  const [bag, setBag] = useState<Record<string, number>>({});
  const [who, setWho] = useState({ name: "", phone: "", email: "" });
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<{ code: string; totalCents: number; expiresAt: string } | null>(null);
  const [pending, start] = useTransition();
  const groups = useMemo(() => [...new Set(products.map((p) => p.group ?? "Products"))], [products]);
  const lines = products.filter((p) => bag[p.id]);
  const total = lines.reduce((n, p) => n + p.priceCents * bag[p.id], 0);
  const set = (id: string, qty: number, max: number) => setBag((b) => {
    const n = { ...b };
    if (qty <= 0) delete n[id]; else n[id] = Math.min(qty, Math.max(1, Math.floor(max)), 20);
    return n;
  });

  if (done) {
    return (
      <section role="status" className="space-y-2 rounded-2xl border border-line bg-surface p-5">
        <h2 className="font-display text-2xl">Your order is reserved</h2>
        <p>Order <span className="font-mono font-semibold">{done.code}</span> · {money(done.totalCents)}, paid at pickup.</p>
        <p className="text-sm text-muted">Pick it up at {salon} by {new Date(done.expiresAt).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })}. Give your name or the order number at the front desk.</p>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      {groups.map((g) => (
        <section key={g} aria-label={g} className="space-y-3">
          {groups.length > 1 && <h2 className="font-display text-2xl">{g}</h2>}
          <ul className="grid gap-3 sm:grid-cols-2">
            {products.filter((p) => (p.group ?? "Products") === g).map((p) => (
              <li key={p.id} className="flex gap-3 rounded-2xl border border-line bg-surface p-3">
                {p.photo
                  // eslint-disable-next-line @next/next/no-img-element -- salon's own product photos
                  ? <img src={p.photo} alt={`${p.brand} ${p.name}`} className="size-24 shrink-0 rounded-xl object-cover" loading="lazy" />
                  : <span aria-hidden className="size-24 shrink-0 rounded-xl bg-background" />}
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="font-semibold">{p.name}{p.variant ? ` · ${p.variant}` : ""}</p>
                  <p className="text-sm text-muted">{p.brand}</p>
                  <p className="text-sm"><span className="font-mono font-semibold">{money(p.priceCents)}</span> · <span className={p.stock.canBuy ? "" : "text-muted"}>{p.stock.label}</span></p>
                  {p.stock.canBuy && (bag[p.id] ? (
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => set(p.id, bag[p.id] - 1, p.available)} aria-label={`One fewer ${p.name}`} className="size-10 rounded-lg border border-line">−</button>
                      <span aria-live="polite" className="w-6 text-center tabular-nums">{bag[p.id]}</span>
                      <button type="button" onClick={() => set(p.id, bag[p.id] + 1, p.available)} disabled={bag[p.id] >= Math.floor(p.available)} aria-label={`One more ${p.name}`} className="size-10 rounded-lg border border-line disabled:opacity-50">+</button>
                    </div>
                  ) : (
                    <button type="button" onClick={() => set(p.id, 1, p.available)} className="rounded-lg border border-line px-3 py-2 text-sm font-semibold">Add to bag</button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {lines.length > 0 && (
        <section aria-label="Your bag" className="space-y-3 rounded-2xl border border-foreground bg-surface p-4">
          <h2 className="font-display text-2xl">Your bag</h2>
          <ul className="divide-y divide-line text-sm">
            {lines.map((p) => <li key={p.id} className="flex justify-between gap-2 py-2"><span>{bag[p.id]} × {p.name}</span><span className="font-mono">{money(p.priceCents * bag[p.id])}</span></li>)}
          </ul>
          <p className="flex justify-between font-semibold"><span>Total, paid at pickup</span><span className="font-mono">{money(total)}</span></p>
          <form onSubmit={(e) => { e.preventDefault(); setErr(null); start(async () => {
            const r = await placeOrder(slug, { items: lines.map((p) => ({ productId: p.id, qty: bag[p.id] })), ...who, source });
            if (r.ok) setDone({ code: r.code, totalCents: r.totalCents, expiresAt: r.expiresAt }); else setErr(r.error);
          }); }} className="space-y-2">
            <input required value={who.name} onChange={(e) => setWho({ ...who, name: e.target.value })} placeholder="Name for pickup" aria-label="Name for pickup" autoComplete="name" maxLength={80} className={input} />
            <input value={who.phone} onChange={(e) => setWho({ ...who, phone: e.target.value })} placeholder="Mobile number" aria-label="Mobile number" autoComplete="tel" type="tel" className={input} />
            <input value={who.email} onChange={(e) => setWho({ ...who, email: e.target.value })} placeholder="Email (optional if you gave a number)" aria-label="Email" autoComplete="email" type="email" className={input} />
            {err && <p role="alert" className="text-sm font-semibold">{err}</p>}
            <button disabled={pending} className="booking-continue w-full rounded-xl px-5 py-3 font-semibold disabled:opacity-60">{pending ? "Reserving…" : "Reserve for pickup"}</button>
          </form>
        </section>
      )}
    </div>
  );
}
