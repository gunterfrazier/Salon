"use client";

import { useEffect, useRef, useState } from "react";
import { MAX_QTY, type ShopProduct } from "@/lib/store/rules";
import type { Merchandising, RetailOffer } from "@/lib/store/merchandising";
import { money } from "@/lib/format";
import { formatDay } from "@/lib/time/zone";
import { PRODUCT_DELIVERY, supports, type CheckoutSettings, type PaymentChoice } from "@/lib/store/checkout";
import ShopCheckout from "./ShopCheckout";
import { variantOptions } from "@/lib/store/variants";
import { clothingVariant, storefrontCards, productDisplayName } from "@/lib/store/apparel";
import { INTENSITY_PRODUCT_ARTWORK_READY, INTENSITY_PRODUCT_ARTWORK_ROOT } from "@/lib/store/intensity-demo-catalog";
import { LUXE_ARTWORK_READY, LUXE_ARTWORK, LUXE_COLLECTIONS, luxeCollection } from "@/lib/store/hollywood-luxe";

import { isRivieraGroup, RIVIERA_ARTWORK_ROOT } from "@/lib/store/retro-riviera-demo-catalog";

type Product = ShopProduct & { regularCents: number | null; stock: { label: string; canBuy: boolean } };

export default function ShopView({ slug, salon, timezone, source, products, merchandising, offer, checkout, pickupPayments, shipping, ordered, logoUrl, coverUrl }: {
  logoUrl?: string | null; coverUrl?: string | null;
  checkout: CheckoutSettings; pickupPayments: PaymentChoice[]; shipping: boolean; ordered: string | null;
  slug: string; salon: string; timezone: string; source: string | null; products: Product[]; merchandising: Merchandising; offer: RetailOffer | null;
}) {
  const luxe = slug === "intensity-salon";
  const key = `chairvana-shop-${slug}`;
  const [optionChoices, setOptionChoices] = useState<Record<string, Record<string, string>>>({});
  const [selectedSizes, setSelectedSizes] = useState<Record<string, string>>({});
  const [bag, setBag] = useState<Record<string, number>>({});
  const [done, setDone] = useState<{ code: string; totalCents: number; expiresAt: string } | null>(null);
  const restored = useRef<string | null>(null);
  useEffect(() => {
    if (restored.current === key) return;
    let previous: { bag: Record<string, number>; orderedItems: string[]; orderId: string } | undefined;
    try { previous = JSON.parse(sessionStorage.getItem(key) ?? "null") ?? undefined; } catch { return; }
    const saved = previous;
    if (!saved) return;
    const frame = requestAnimationFrame(() => {
      restored.current = key;
      const valid = products.filter((p) => p.stock.canBuy && saved.bag[p.id]
        && (ordered !== saved.orderId || !saved.orderedItems.includes(p.id)));
      setBag(Object.fromEntries(valid.map((p) => [p.id, Math.min(Math.floor(p.available), MAX_QTY, saved.bag[p.id])])));
      sessionStorage.removeItem(key);
    });
    return () => cancelAnimationFrame(frame);
  }, [key, ordered, products]);
  const [group, setGroup] = useState<string | null>(null);
  const [category, setCategory] = useState<string | null>(null);
  const selectGroup = (g: string | null) => { setCategory(null); setGroup(g); };
  const artwork = luxe && LUXE_ARTWORK_READY;
  const groups = [...new Set(products.map((p) => p.group ?? "Products"))];
  const inStock = products.filter((p) => p.stock.canBuy);
  const collection = merchandising.featuredGroup ? inStock.filter((p) => p.group === merchandising.featuredGroup) : [];
  const featured = collection.length ? collection : inStock;
  const lead = featured.find((p) => p.photo);
  const featuredGroup = collection.length ? merchandising.featuredGroup : "";
  const categoryPhoto = (g: string) => products.find((p) => (p.group ?? "Products") === g && p.photo)?.photo;
  const shown = category ? products.filter((p) => category === "retro-riviera" ? isRivieraGroup(p.group) : category === "hollywood-luxe" ? !isRivieraGroup(p.group) && ["haircare", "styling", "gifts"].some(id => id === luxeCollection(p.group)?.id) : luxeCollection(p.group)?.id === category) : group ? products.filter((p) => (p.group ?? "Products") === group) : products;
  const cards = storefrontCards(shown);
  const featuredCards = storefrontCards(featured);
  const allCards = storefrontCards(products);
  const lines = products.filter((p) => bag[p.id]);
  const count = lines.reduce((n, p) => n + bag[p.id], 0);
  const acceptPickup = pickupPayments.length > 0 && products.some((p) => supports(p.delivery, "pickup"));
  const acceptShipping = shipping && products.some((p) => supports(p.delivery, "shipping"));
  const deliveryLabel = (p: Product) => p.delivery === "both" && !acceptShipping && acceptPickup
    ? "Pickup only right now"
    : p.delivery === "both" && acceptShipping && !acceptPickup
      ? "Shipping only right now"
      : PRODUCT_DELIVERY.find(([value]) => value === p.delivery)?.[1];
  const set = (id: string, qty: number, max: number) => setBag((b) => {
    const n = { ...b };
    if (qty <= 0) delete n[id]; else n[id] = Math.min(qty, Math.max(1, Math.floor(max)), MAX_QTY);
    return n;
  });

  return (
    <div className="space-y-6">
      {luxe && <p role="note" className="rounded-xl border border-line px-4 py-2 text-center text-sm text-muted">Demo boutique · Sample products and prices · No real purchases</p>}
      <header className={luxe ? "relative isolate grid aspect-[9/16] min-h-[36rem] overflow-hidden rounded-3xl border border-[#c6a36b] bg-[#191717] text-[#f8efe3] sm:aspect-auto sm:min-h-[30rem]" : "grid overflow-hidden rounded-3xl border border-line bg-surface sm:grid-cols-[1.5fr_1fr]"}>
        {artwork ? (
          <picture className="absolute inset-0 -z-20">
            <source media="(min-width: 640px)" srcSet={LUXE_ARTWORK.desktop} />
            {/* eslint-disable-next-line @next/next/no-img-element -- responsive local campaign assets */}
            <img src={LUXE_ARTWORK.mobile} alt="" fetchPriority="high" className="h-full w-full object-cover object-top sm:object-right" />
          </picture>
        ) : luxe && (coverUrl || lead?.photo) && (
          // eslint-disable-next-line @next/next/no-img-element -- salon-managed image sources
          <img src={(coverUrl || lead?.photo)!} alt="" className="absolute inset-0 -z-20 h-full w-full object-cover object-right" />
        )}
        {luxe && <div aria-hidden="true" className={artwork ? "absolute inset-0 -z-10 bg-gradient-to-t from-black/90 via-black/10 via-[38%] to-transparent sm:bg-gradient-to-r sm:from-black/85 sm:via-black/45 sm:via-50% sm:to-transparent" : "absolute inset-0 -z-10 bg-gradient-to-r from-black/95 via-black/70 to-black/15"} />}
        <div className={luxe ? "flex max-w-xl flex-col items-start justify-end space-y-3 p-5 sm:space-y-4 sm:justify-center sm:p-12" : "space-y-4 p-6 sm:p-9"}>
          {luxe ? <>
            {logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- salon-managed logo
              <img src={logoUrl} alt={salon} className="ml-0 max-h-20 w-auto max-w-[75%] self-start object-contain object-left sm:-ml-[7%] sm:max-h-24 sm:max-w-[87%]" />
            ) : <p className="font-serif text-2xl tracking-[0.18em] text-[#ddbd86]">{salon.toUpperCase()}</p>}
            <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[#ddbd86]">The Beauty Boutique</p>
          </> : <p className="text-sm font-semibold text-muted">{salon} shop</p>}
          <h1 className={luxe ? "max-w-lg font-serif text-3xl italic text-[#f4d7a7] sm:text-6xl" : "max-w-lg font-display text-3xl sm:text-5xl"}>{merchandising.headline || (luxe ? "Style with Intensity" : "Take salon care home")}</h1>
          {(merchandising.intro || luxe) && <p className={luxe ? "max-w-md text-[#f8efe3]" : "max-w-md text-muted"}>{merchandising.intro || "Salon-quality products, styling essentials and more."}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <a href="#shop-products" onClick={() => selectGroup(featuredGroup || null)} className={luxe ? "inline-flex min-h-11 items-center rounded-full bg-[#e8b2b5] px-6 font-semibold text-[#191717] hover:bg-[#f1c8ca]" : "booking-continue inline-flex min-h-11 items-center rounded-xl px-4 font-semibold"}>
              {featuredGroup ? `Shop ${featuredGroup}` : luxe ? "Shop the collection" : "Browse products"}
            </a>
            {count > 0 && <a href="#shop-bag" className="inline-flex min-h-11 items-center rounded-xl border border-line px-4 font-semibold">View bag ({count})</a>}
          </div>
          <p className={luxe ? "text-sm text-[#f8efe3]" : "text-sm text-muted"}>
            {acceptPickup && (pickupPayments.includes("at_pickup")
              ? `Reserve for pickup. Unpaid orders are held for ${checkout.holdDays} day${checkout.holdDays === 1 ? "" : "s"}.`
              : "Pay online and pick up at the salon.")}
            {acceptShipping && `${acceptPickup ? " " : ""}U.S. shipping on eligible items.`}
          </p>
        </div>
        {!luxe && lead?.photo && (
          // eslint-disable-next-line @next/next/no-img-element -- salon-managed image sources
          <img src={lead.photo} alt={lead.name} className="max-h-72 w-full object-cover sm:h-full sm:max-h-96" />
        )}
      </header>

      {artwork ? <section aria-labelledby="luxe-collections-heading" className="space-y-4">
        <h2 id="luxe-collections-heading" className="text-center font-serif text-3xl text-[#ddbd86]">Shop by Collection</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {LUXE_COLLECTIONS.map((entry) => {
            const available = products.some((p) => luxeCollection(p.group)?.id === entry.id);
            return <button key={entry.id} type="button" aria-pressed={category === entry.id} disabled={!available} onClick={() => { setGroup(null); setCategory(entry.id); document.getElementById("shop-products")?.scrollIntoView({ block: "start" }); }} className="overflow-hidden rounded-xl border border-[#c6a36b]/70 bg-surface text-center disabled:opacity-70">
              {/* eslint-disable-next-line @next/next/no-img-element -- local collection photography */}
              <img src={LUXE_ARTWORK[entry.id]} alt="" width={1200} height={900} loading="lazy" className="aspect-[4/3] w-full object-cover" />
              <span className="block px-2 py-3 font-serif text-base">{entry.title}{!available && <span className="block font-sans text-xs text-muted">Coming soon</span>}</span>
            </button>;
          })}
        </div>
      </section> : luxe && groups.length > 0 && <section aria-labelledby="collection-heading" className="space-y-4">
        <h2 id="collection-heading" className="text-center font-serif text-3xl text-[#ddbd86]">Shop by Collection</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {groups.map((g) => {
            const photo = categoryPhoto(g);
            return <button key={g} type="button" aria-pressed={group === g} onClick={() => { selectGroup(g); document.getElementById("shop-products")?.scrollIntoView({ block: "start" }); }} className="group overflow-hidden rounded-xl border border-[#c6a36b]/70 bg-surface text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8b2b5]">
              {photo ? (
                // eslint-disable-next-line @next/next/no-img-element -- actual catalog image
                <img src={photo} alt="" loading="lazy" className="aspect-[4/3] w-full object-cover transition-transform group-hover:scale-105" />
              ) : <div className="aspect-[4/3] bg-gradient-to-br from-[#e8b2b5] to-[#191717]" />}
              <span className="block px-3 py-3 text-center font-serif text-base text-[#f8efe3]">{g}</span>
            </button>;
          })}
        </div>
      </section>}

      {offer && <aside aria-label="Store special" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-4">
        <div>
          <h2 className="text-lg font-semibold">{offer.percent}% off {offer.group}</h2>
          <p className="text-sm text-muted">Order for pickup by {formatDay(offer.endsOn, { month: "long", day: "numeric" })}.</p>
        </div>
        <a href="#shop-products" onClick={() => selectGroup(offer.group)} className="booking-continue inline-flex min-h-11 items-center rounded-xl px-4 text-sm font-semibold">Shop the special</a>
      </aside>}

      {luxe && <section aria-labelledby="boutique-lines" className="space-y-3">
        <h2 id="boutique-lines" className="font-serif text-2xl text-[#ddbd86]">Explore our collections</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[{ title: "Hollywood Luxe", image: LUXE_ARTWORK.haircare, id: "hollywood-luxe", group: null }, { title: "Retro Glam", image: INTENSITY_PRODUCT_ARTWORK_READY ? `${INTENSITY_PRODUCT_ARTWORK_ROOT}/campaign-retro-glam.webp` : LUXE_ARTWORK.apparel, id: null, group: "Retro Glam" }, { title: "Retro Riviera", image: INTENSITY_PRODUCT_ARTWORK_READY ? `${RIVIERA_ARTWORK_ROOT}/campaigns/swimwear-collection.webp` : LUXE_ARTWORK.apparel, id: "retro-riviera", group: null }, { title: "Accessories", image: INTENSITY_PRODUCT_ARTWORK_READY ? `${INTENSITY_PRODUCT_ARTWORK_ROOT}/campaign-accessories.webp` : LUXE_ARTWORK.apparel, id: null, group: "Accessories" }].map(line => <button key={line.title} type="button" className="overflow-hidden rounded-xl border border-[#c6a36b]/70 bg-surface text-left" aria-pressed={line.id ? category === line.id : group === line.group && !category} onClick={() => { selectGroup(line.group); if (line.id) setCategory(line.id); document.getElementById("shop-products")?.scrollIntoView({ block: "start" }); }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- local boutique campaign image */}
            <img src={line.image} alt="" className="aspect-[3/2] w-full object-cover" loading="lazy" />
            <span className="block p-3 font-serif text-base">{line.title}</span>
          </button>)}
        </div>
      </section>}
      {luxe && category === "retro-riviera" && <section aria-label="Retro Riviera campaigns" className="grid gap-3 sm:grid-cols-2">
        {[{ name: "Swimwear", group: "Riviera Swimwear", file: "swimwear-collection.webp" }, { name: "Resortwear", group: "Riviera Resortwear", file: "resortwear-collection.webp" }].map(c => <button key={c.group} type="button" onClick={() => { selectGroup(c.group); document.getElementById("shop-products")?.scrollIntoView({ block: "start" }); }} className="overflow-hidden rounded-xl border border-line bg-surface">
          {/* eslint-disable-next-line @next/next/no-img-element -- local campaign artwork */}
          <img src={RIVIERA_ARTWORK_ROOT + "/campaigns/" + c.file} alt={c.name + " collection illustration"} loading="lazy" className="aspect-[3/2] w-full object-contain" />
          <span className="block p-3 font-serif">{c.name}</span>
        </button>)}
      </section>}
      {!group && !category && featured.length > 0 && <section aria-labelledby="featured-heading" className="space-y-3">
        <h2 id="featured-heading" className="font-display text-2xl">{featuredGroup || "Featured products"}</h2>
        <ul className="grid gap-3 sm:grid-cols-3">
          {featuredCards.slice(0, 3).map(card => { const p = card.variants[0]; return <li key={card.id}><a href={`#product-${allCards.find(c => c.variants.some(v => v.id === p.id))?.id ?? card.id}`} className="flex min-h-16 items-center gap-3 rounded-2xl border border-line bg-surface p-3 text-sm font-semibold hover:underline">
            {p.photo && (
              // eslint-disable-next-line @next/next/no-img-element -- salon-managed image sources
              <img src={p.photo} alt="" width={48} height={48} className="size-12 rounded-lg object-cover" loading="lazy" />
            )}
            <span>{p.name}<span className="mt-0.5 block font-normal text-muted">{money(p.priceCents)}</span></span>
          </a></li>; })}
        </ul>
      </section>}

      <section id="shop-products" aria-labelledby="products-heading" className="scroll-mt-4 space-y-3">
        <h2 id="products-heading" className="font-display text-2xl">{category === "retro-riviera" ? "Retro Riviera" : category === "hollywood-luxe" ? "Hollywood Luxe" : LUXE_COLLECTIONS.find((entry) => entry.id === category)?.title || group || "Browse products"}</h2>
        {groups.length > 1 && <div role="group" aria-label="Product categories" className="flex flex-wrap gap-2">
          {[null, ...groups].map((g) => <button key={g ?? "all"} type="button" aria-pressed={!category && group === g} onClick={() => selectGroup(g)}
            className={`min-h-11 rounded-full border px-4 text-sm font-semibold ${!category && group === g ? "booking-continue border-transparent" : "border-line bg-surface"}`}>{g ?? "All products"}</button>)}
        </div>}
        {shown.length === 0 ? <p className="rounded-2xl border border-line bg-surface p-4 text-muted">No products are available to browse right now.</p> :
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {cards.map(card => {
              const structured = variantOptions(card.variants[0]);
              const choices = optionChoices[card.id] ?? {};
              const axes = Object.keys(structured ?? {});
              const selected = structured ? card.variants.find(v => axes.every(k => variantOptions(v)?.[k] === choices[k])) : card.variants.find(v => v.id === selectedSizes[card.id]);
              const p = selected ?? card.variants[0];
              const clothing = clothingVariant(p);
              const needsSize = !!(clothing || structured) && !selected;
              const low = Math.min(...card.variants.map(v => v.priceCents));
              const high = Math.max(...card.variants.map(v => v.priceCents));
              return (
              <li key={card.id} id={`product-${card.id}`} className="flex scroll-mt-4 flex-col overflow-hidden rounded-2xl border border-line bg-surface">
                {p.photo ? (
                  // eslint-disable-next-line @next/next/no-img-element -- salon's own product photos
                  <img src={p.photo} alt={p.id.startsWith("intensity-demo-") && !INTENSITY_PRODUCT_ARTWORK_READY ? "Illustrative collection photograph" : `${p.brand} ${p.name}`} className={luxe && INTENSITY_PRODUCT_ARTWORK_READY && p.id.startsWith("intensity-demo-") ? "aspect-square w-full bg-[#f8efe3] object-contain" : "aspect-[4/3] w-full bg-background object-cover"} loading="lazy" />
                ) : <div className="grid min-h-24 place-items-center bg-background px-4 text-center text-sm text-muted">Photo unavailable</div>}
                <div className="flex flex-1 flex-col space-y-2 p-4">
                  <p className="text-xs font-semibold text-muted">{[p.brand, p.group].filter(Boolean).join(" · ")}</p>
                  {p.id.startsWith("intensity-demo-") && <p className="text-xs text-muted">{INTENSITY_PRODUCT_ARTWORK_READY ? "Concept product image" : "Illustrative collection photo"}</p>}
                  <h3 className="font-semibold">{structured ? p.name : clothing ? [p.name, clothing.color].filter(Boolean).join(" · ") : productDisplayName(p)}</h3>
                  {structured && axes.map(axis => <fieldset key={axis} className="space-y-2"><legend className="text-sm font-semibold">Select {axis.toLowerCase()}</legend><div className="flex flex-wrap gap-2">{[...new Set(card.variants.map(v => variantOptions(v)?.[axis]).filter((v): v is string => !!v))].map(value => <button key={value} type="button" aria-pressed={choices[axis] === value} onClick={() => setOptionChoices(old => ({ ...old, [card.id]: { ...choices, [axis]: value } }))} className={`min-h-11 rounded-lg border px-3 text-sm font-semibold ${choices[axis] === value ? "booking-continue border-transparent" : "border-line"}`}>{value}</button>)}</div></fieldset>)}
                  {structured && !selected && axes.every(k => choices[k]) && <p role="status" className="text-sm text-muted">This combination is unavailable. Choose different options.</p>}
                  {!structured && clothing && <fieldset className="space-y-2"><legend className="text-sm font-semibold">Select size</legend><div className="flex flex-wrap gap-2">{card.variants.map(v => <button key={v.id} type="button" aria-pressed={selected?.id === v.id} aria-label={`${p.name}, size ${clothingVariant(v)?.size}${v.stock.canBuy ? "" : ", unavailable"}`} disabled={!v.stock.canBuy && !bag[v.id]} onClick={() => setSelectedSizes(s => ({ ...s, [card.id]: v.id }))} className={`min-h-11 min-w-11 rounded-lg border px-3 text-sm font-semibold disabled:line-through disabled:opacity-40 ${selected?.id === v.id ? "booking-continue border-transparent" : "border-line"}`}>{clothingVariant(v)?.size}</button>)}</div></fieldset>}
                  <p className="text-sm text-muted">{deliveryLabel(p)}</p>
                  {(merchandising.descriptions[p.id] || p.size) && <p className="text-sm text-muted">{[merchandising.descriptions[p.id], p.size].filter(Boolean).join(" · ")}</p>}
                  <p className="mt-auto pt-1 text-sm">{!needsSize && p.regularCents !== null && <del className="mr-2 text-muted"><span className="sr-only">Regular price </span>{money(p.regularCents)}</del>}<span className="font-semibold tabular-nums">{needsSize && low !== high ? `${money(low)} – ${money(high)}` : money(p.priceCents)}</span> · <span className="text-muted">{!needsSize && p.regularCents !== null ? "Pickup special · " : ""}{needsSize ? "Choose options" : p.stock.label}</span></p>
                  {needsSize ? <button type="button" disabled className="min-h-11 self-start rounded-xl border border-line px-4 text-sm text-muted">Select options first</button> : (p.stock.canBuy || bag[p.id]) && (bag[p.id] ? (
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => set(p.id, bag[p.id] - 1, p.available)} aria-label={`One fewer ${p.name}`} className="size-11 rounded-lg border border-line">−</button>
                      <span aria-live="polite" className="w-6 text-center tabular-nums">{bag[p.id]}</span>
                      <button type="button" onClick={() => set(p.id, bag[p.id] + 1, p.available)} disabled={!p.stock.canBuy || bag[p.id] >= Math.min(MAX_QTY, Math.floor(p.available))} aria-label={`One more ${p.name}`} className="size-11 rounded-lg border border-line disabled:opacity-50">+</button>
                    </div>
                  ) : (
                    <button type="button" onClick={() => set(p.id, 1, p.available)} aria-label={`Add ${p.name} to bag`} className="booking-continue min-h-11 self-start rounded-xl px-4 text-sm font-semibold">Add to bag</button>
                  ))}
                </div>
              </li>
            ); })}
          </ul>}
      </section>

      {done && <section role="status" className="space-y-2 rounded-2xl border border-line bg-surface p-5">
        <h2 className="font-display text-2xl">{luxe ? "Demo order complete" : "Your order is reserved"}</h2>
        <p>{luxe ? "Sample order " : "Order "}<span className="font-mono font-semibold">{done.code}</span> · {money(done.totalCents)} {luxe ? " · No payment was collected." : " before any applicable tax at pickup."}</p>
        {luxe ? <p className="text-sm text-muted">No inventory was reserved, and nothing will be shipped. Thank you for exploring the demonstration.</p> : <p className="text-sm text-muted">Pick up at {salon} by {new Date(done.expiresAt).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: timezone })}. Give the front desk your name or order number.</p>}
      </section>}
      {lines.length > 0 && <>
        <section id="shop-bag" aria-label="Your bag" className="scroll-mt-4 space-y-3 rounded-2xl border border-line bg-surface p-4">
          <h2 className="font-display text-2xl">Your bag</h2>
          <ul className="divide-y divide-line text-sm">
            {lines.map((p) => <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>{bag[p.id]} × {productDisplayName(p)}<span className="block text-muted">{deliveryLabel(p)}</span></span>
              <button type="button" onClick={() => set(p.id, 0, p.available)} className="min-h-11 underline" aria-label={`Remove ${productDisplayName(p)}`}>Remove</button>
            </li>)}
          </ul>
          <a href="#shop-checkout" className="booking-continue inline-flex min-h-11 items-center rounded-xl px-4 font-semibold">Checkout</a>
        </section>
        <ShopCheckout items={lines.map((p) => ({ ...p, qty: bag[p.id] }))} slug={slug} source={source}
          settings={checkout} pickupPayments={pickupPayments} shipping={shipping}
          onPay={(orderId, orderedItems) => {
            try { sessionStorage.setItem(key, JSON.stringify({ orderId, orderedItems, bag })); } catch { /* Checkout works without storage. */ }
          }}
          onReserved={(order, orderedItems) => {
            setDone(order);
            setBag((current) => Object.fromEntries(Object.entries(current).filter(([id]) => !orderedItems.includes(id))));
          }} />
      </>}
      {count > 0 && <a href="#shop-bag" className="booking-continue fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-10 mx-auto flex min-h-11 max-w-sm items-center justify-between rounded-xl px-4 py-2 font-semibold shadow-lg md:inset-x-auto md:right-6">
        View bag ({count})
      </a>}
    </div>
  );
}
