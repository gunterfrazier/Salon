"use client";

import { useState, useTransition } from "react";
import { DEFAULT_HOLD_DAYS, MAX_QTY, type ShopProduct } from "@/lib/store/rules";
import type { Merchandising, RetailOffer } from "@/lib/store/merchandising";
import { money } from "@/lib/format";
import { formatDay } from "@/lib/time/zone";
import { useRouter } from "next/navigation";
import { placeOrder } from "./actions";

type Product = ShopProduct & { regularCents: number | null; stock: { label: string; canBuy: boolean } };

const input = "w-full rounded-lg border border-line bg-background px-3 py-2.5 text-base";

export default function ShopView({ slug, salon, timezone, source, products, merchandising, offer }: {
  slug: string; salon: string; timezone: string; source: string | null; products: Product[]; merchandising: Merchandising; offer: RetailOffer | null;
}) {
  const router = useRouter();
  const [bag, setBag] = useState<Record<string, number>>({});
  const [who, setWho] = useState({ name: "", phone: "", email: "" });
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<{ code: string; totalCents: number; expiresAt: string } | null>(null);
  const [pending, start] = useTransition();
  const [group, setGroup] = useState<string | null>(null);
  const groups = [...new Set(products.map((p) => p.group ?? "Products"))];
  const inStock = products.filter((p) => p.stock.canBuy);
  const collection = merchandising.featuredGroup ? inStock.filter((p) => p.group === merchandising.featuredGroup) : [];
  const featured = collection.length ? collection : inStock;
  const lead = featured.find((p) => p.photo);
  const featuredGroup = collection.length ? merchandising.featuredGroup : "";
  const shown = group ? products.filter((p) => (p.group ?? "Products") === group) : products;
  const count = Object.values(bag).reduce((n, qty) => n + qty, 0);
  const lines = products.filter((p) => bag[p.id]);
  const total = lines.reduce((n, p) => n + p.priceCents * bag[p.id], 0);
  const set = (id: string, qty: number, max: number) => setBag((b) => {
    const n = { ...b };
    if (qty <= 0) delete n[id]; else n[id] = Math.min(qty, Math.max(1, Math.floor(max)), MAX_QTY);
    return n;
  });

  if (done) {
    return (
      <section role="status" className="space-y-2 rounded-2xl border border-line bg-surface p-5">
        <h2 className="font-display text-2xl">Your order is reserved</h2>
        <p>Order <span className="font-mono font-semibold">{done.code}</span> · {money(done.totalCents)}, paid at pickup.</p>
        <p className="text-sm text-muted">Pick it up at {salon} by {new Date(done.expiresAt).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: timezone })}. Give your name or the order number at the front desk.</p>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      <header className="grid overflow-hidden rounded-3xl border border-line bg-surface sm:grid-cols-[1.5fr_1fr]">
        <div className="space-y-4 p-6 sm:p-9">
          <p className="text-sm font-semibold text-muted">{salon} shop</p>
          <h1 className="max-w-lg font-display text-3xl sm:text-5xl">{merchandising.headline || "Take salon care home"}</h1>
          {merchandising.intro && <p className="max-w-md text-muted">{merchandising.intro}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <a href="#shop-products" onClick={() => setGroup(featuredGroup || null)} className="booking-continue inline-flex min-h-11 items-center rounded-xl px-4 font-semibold">
              {featuredGroup ? `Shop ${featuredGroup}` : "Browse products"}
            </a>
            {count > 0 && <a href="#shop-bag" className="inline-flex min-h-11 items-center rounded-xl border border-line px-4 font-semibold">View bag ({count})</a>}
          </div>
          <p className="text-sm text-muted">Reserve online. Pick up and pay at the salon within {DEFAULT_HOLD_DAYS} days.</p>
        </div>
        {lead?.photo && (
          // eslint-disable-next-line @next/next/no-img-element -- salon-managed image sources
          <img src={lead.photo} alt={lead.name} className="max-h-72 w-full object-cover sm:h-full sm:max-h-96" />
        )}
      </header>

      {offer && <aside aria-label="Store special" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-4">
        <div>
          <h2 className="text-lg font-semibold">{offer.percent}% off {offer.group}</h2>
          <p className="text-sm text-muted">Reserve by {formatDay(offer.endsOn, { month: "long", day: "numeric" })}. Pay at pickup.</p>
        </div>
        <a href="#shop-products" onClick={() => setGroup(offer.group)} className="booking-continue inline-flex min-h-11 items-center rounded-xl px-4 text-sm font-semibold">Shop the special</a>
      </aside>}

      {!group && featured.length > 0 && <section aria-labelledby="featured-heading" className="space-y-3">
        <h2 id="featured-heading" className="font-display text-2xl">{featuredGroup || "Featured products"}</h2>
        <ul className="grid gap-3 sm:grid-cols-3">
          {featured.slice(0, 3).map((p) => <li key={p.id}><a href={`#product-${p.id}`} className="flex min-h-16 items-center gap-3 rounded-2xl border border-line bg-surface p-3 text-sm font-semibold hover:underline">
            {p.photo && (
              // eslint-disable-next-line @next/next/no-img-element -- salon-managed image sources
              <img src={p.photo} alt="" width={48} height={48} className="size-12 rounded-lg object-cover" loading="lazy" />
            )}
            <span>{p.name}<span className="mt-0.5 block font-normal text-muted">{money(p.priceCents)}</span></span>
          </a></li>)}
        </ul>
      </section>}

      <section id="shop-products" aria-labelledby="products-heading" className="scroll-mt-4 space-y-3">
        <h2 id="products-heading" className="font-display text-2xl">Browse products</h2>
        {groups.length > 1 && <div role="group" aria-label="Product categories" className="flex flex-wrap gap-2">
          {[null, ...groups].map((g) => <button key={g ?? "all"} type="button" aria-pressed={group === g} onClick={() => setGroup(g)}
            className={`min-h-11 rounded-full border px-4 text-sm font-semibold ${group === g ? "booking-continue border-transparent" : "border-line bg-surface"}`}>{g ?? "All products"}</button>)}
        </div>}
        {shown.length === 0 ? <p className="rounded-2xl border border-line bg-surface p-4 text-muted">No products are available to browse right now.</p> :
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((p) => (
              <li key={p.id} id={`product-${p.id}`} className="flex scroll-mt-4 flex-col overflow-hidden rounded-2xl border border-line bg-surface">
                {p.photo ? (
                  // eslint-disable-next-line @next/next/no-img-element -- salon's own product photos
                  <img src={p.photo} alt={`${p.brand} ${p.name}`} className="aspect-[4/3] w-full bg-background object-cover" loading="lazy" />
                ) : <div className="grid min-h-24 place-items-center bg-background px-4 text-center text-sm text-muted">Photo unavailable</div>}
                <div className="flex flex-1 flex-col space-y-2 p-4">
                  <p className="text-xs font-semibold text-muted">{[p.brand, p.group].filter(Boolean).join(" · ")}</p>
                  <h3 className="font-semibold">{p.name}{p.variant ? ` · ${p.variant}` : ""}</h3>
                  {(merchandising.descriptions[p.id] || p.size) && <p className="text-sm text-muted">{[merchandising.descriptions[p.id], p.size].filter(Boolean).join(" · ")}</p>}
                  <p className="mt-auto pt-1 text-sm">{p.regularCents !== null && <del className="mr-2 text-muted"><span className="sr-only">Regular price </span>{money(p.regularCents)}</del>}<span className="font-semibold tabular-nums">{money(p.priceCents)}</span> · <span className="text-muted">{p.stock.label}</span></p>
                  {p.stock.canBuy && (bag[p.id] ? (
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => set(p.id, bag[p.id] - 1, p.available)} aria-label={`One fewer ${p.name}`} className="size-11 rounded-lg border border-line">−</button>
                      <span aria-live="polite" className="w-6 text-center tabular-nums">{bag[p.id]}</span>
                      <button type="button" onClick={() => set(p.id, bag[p.id] + 1, p.available)} disabled={bag[p.id] >= Math.min(MAX_QTY, Math.floor(p.available))} aria-label={`One more ${p.name}`} className="size-11 rounded-lg border border-line disabled:opacity-50">+</button>
                    </div>
                  ) : (
                    <button type="button" onClick={() => set(p.id, 1, p.available)} aria-label={`Add ${p.name} to bag`} className="booking-continue min-h-11 self-start rounded-xl px-4 text-sm font-semibold">Add to bag</button>
                  ))}
                </div>
              </li>
            ))}
          </ul>}
      </section>

      {lines.length > 0 && (
        <section id="shop-bag" aria-label="Your bag" className="scroll-mt-4 space-y-3 rounded-2xl border border-line bg-surface p-4">
          <h2 className="font-display text-2xl">Your bag</h2>
          <ul className="divide-y divide-line text-sm">
            {lines.map((p) => <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>{bag[p.id]} × {p.name}</span>
              <span className="flex items-center gap-3">
                <button type="button" onClick={() => set(p.id, bag[p.id] - 1, p.available)} className="min-h-11 underline" aria-label={`Remove one ${p.name}`}>Remove one</button>
                <span className="tabular-nums">{money(p.priceCents * bag[p.id])}</span>
              </span>
            </li>)}
          </ul>
          <p className="flex justify-between font-semibold"><span>Total, paid at pickup</span><span className="font-mono">{money(total)}</span></p>
          <p className="text-sm text-muted">Pick up and pay at {salon} within {DEFAULT_HOLD_DAYS} days.</p>
          <form onSubmit={(e) => { e.preventDefault(); setErr(null); start(async () => {
            const r = await placeOrder(slug, { items: lines.map((p) => ({ productId: p.id, qty: bag[p.id] })), ...who, source, expectedTotal: total });
            if (r.ok) setDone({ code: r.code, totalCents: r.totalCents, expiresAt: r.expiresAt }); else {
              setErr(r.error);
              if (r.priceChanged) router.refresh();
            }
          }); }} className="space-y-2">
            <input required value={who.name} onChange={(e) => setWho({ ...who, name: e.target.value })} placeholder="Name for pickup" aria-label="Name for pickup" autoComplete="name" maxLength={80} className={input} />
            <input value={who.phone} onChange={(e) => setWho({ ...who, phone: e.target.value })} placeholder="Mobile number" aria-label="Mobile number" autoComplete="tel" type="tel" className={input} />
            <input value={who.email} onChange={(e) => setWho({ ...who, email: e.target.value })} placeholder="Email (optional if you gave a number)" aria-label="Email" autoComplete="email" type="email" className={input} />
            {err && <p role="alert" className="text-sm font-semibold">{err}</p>}
            <button disabled={pending} className="booking-continue w-full rounded-xl px-5 py-3 font-semibold disabled:opacity-60">{pending ? "Reserving…" : "Reserve for pickup"}</button>
          </form>
        </section>
      )}
      {count > 0 && <a href="#shop-bag" className="booking-continue fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-10 mx-auto flex min-h-11 max-w-sm items-center justify-between rounded-xl px-4 py-2 font-semibold shadow-lg md:inset-x-auto md:right-6 md:gap-6">
        <span>View bag ({count})</span><span className="tabular-nums">{money(total)}</span>
      </a>}
    </div>
  );
}
