"use client";

import Link from "next/link";
import { type ReactNode, useState, useTransition } from "react";
import type { Merchandising, RetailOffer } from "@/lib/store/merchandising";
import { money } from "@/lib/format";
import { disconnectShopify, saveLinks, saveMerchandising } from "./actions";

const card = "space-y-3 rounded-2xl border border-line bg-surface p-4";
const input = "w-full rounded-lg border border-line bg-background px-3 py-2.5 text-base";
const btn = "rounded-lg border border-line px-3 py-2 text-sm font-semibold hover:bg-background disabled:opacity-60";
const primary = "rounded-lg bg-foreground px-4 py-2.5 font-semibold text-background disabled:opacity-60";

export default function StoreSettingsView({ slug, catalog, merchandising, links, shopify, program, notice, checkout }: {
  slug: string | null;
  catalog: { id: string; name: string; group: string | null }[];
  merchandising: Merchandising;
  checkout: ReactNode;
  links: { key: string; label: string; url: string; clicks: number }[];
  shopify: { available: boolean; isOwner: boolean; connection: { domain: string; status: string; detail: string | null } | null };
  program: { id: string; name: string; min: number; advertised: number | null; consumer: boolean }[] | null;
  notice: string | null;
}) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(notice);
  const [rows, setRows] = useState(links.length ? links.map(({ key, label, url }) => ({ key, label, url })) : [{ key: "", label: "", url: "" }]);
  const listed = catalog.length;
  const groups = [...new Set(catalog.flatMap((p) => p.group ? [p.group] : []))];
  const [display, setDisplay] = useState(merchandising);
  const offer = display.retailOffer;
  const updateOffer = (changes: Partial<RetailOffer>) => {
    if (offer) setDisplay({ ...display, retailOffer: { ...offer, ...changes } });
  };
  const [shop, setShop] = useState("");

  return (
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-4">
      <header>
        <h1 className="font-display text-3xl">Online store</h1>
        <p className="text-sm text-muted">Ways to sell online. Each one is separate: use any, all or none.</p>
      </header>
      {msg && <p role="status" className="rounded-xl border border-line bg-surface p-3 text-sm font-semibold">{msg}</p>}

      <section aria-labelledby="own-h" className={card}>
        <h2 id="own-h" className="text-lg font-semibold">Your Chairvana shop</h2>
        <p className="text-sm">{listed > 0 ? `${listed} product${listed === 1 ? "" : "s"} listed. Choose payment and delivery options below.` : "Nothing listed yet. Choose products under Inventory → Online."}</p>
        <div className="flex flex-wrap gap-2">
          <Link href="/app/inventory" className={btn}>Choose products</Link>
          <Link href="/app/sell/orders" className={btn}>Online orders</Link>
          {slug && listed > 0 && <a href={`/s/${slug}/shop`} target="_blank" rel="noreferrer" className={btn}>See your shop</a>}
        </div>
      </section>

      {checkout}

      {listed > 0 && <section aria-labelledby="display-h" className={card}>
        <h2 id="display-h" className="text-lg font-semibold">Shop display</h2>
        <form className="space-y-3" onSubmit={(event) => {
          event.preventDefault();
          start(async () => {
            const result = await saveMerchandising(display);
            setMsg(result.ok ? result.message ?? "Saved." : result.error);
          });
        }}>
          <label className="block space-y-1 text-sm">Headline
            <input className={input} value={display.headline} placeholder="Take salon care home" maxLength={75} onChange={(e) => setDisplay({ ...display, headline: e.target.value })} />
          </label>
          <label className="block space-y-1 text-sm">Intro
            <textarea className={input} value={display.intro} maxLength={180} rows={2} onChange={(e) => setDisplay({ ...display, intro: e.target.value })} />
          </label>
          <label className="block space-y-1 text-sm">Featured category
            <select className={input} value={display.featuredGroup} onChange={(e) => setDisplay({ ...display, featuredGroup: e.target.value })}>
              <option value="">All categories</option>
              {groups.map((group) => <option key={group}>{group}</option>)}
            </select>
          </label>
          {groups.length > 0 && <fieldset className="space-y-2 rounded-xl border border-line p-3">
            <legend className="px-1 text-sm font-semibold">Scheduled pickup special</legend>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="size-5" checked={!!offer} onChange={(e) => setDisplay({ ...display,
                retailOffer: e.target.checked ? { group: groups[0], percent: 10, startsOn: "", endsOn: "" } : null,
              })} />
              Promote one product category
            </label>
            {offer && <>
              <p className="text-sm text-muted">The offer applies when the customer reserves online during these dates in the salon’s time zone.</p>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="block space-y-1 text-sm">Discounted category
                  <select required className={input} value={offer.group} onChange={(e) => updateOffer({ group: e.target.value })}>
                    {offer.group && !groups.includes(offer.group) && <option>{offer.group}</option>}
                    {groups.map((name) => <option key={name}>{name}</option>)}
                  </select>
                </label>
                <label className="block space-y-1 text-sm">Percent off
                  <input required type="number" min="1" max="90" className={input} value={offer.percent || ""} onChange={(e) => updateOffer({ percent: Number(e.target.value) })} />
                </label>
                <label className="block space-y-1 text-sm">Starts on
                  <input required type="date" className={input} value={offer.startsOn} onChange={(e) => updateOffer({ startsOn: e.target.value })} />
                </label>
                <label className="block space-y-1 text-sm">Ends on
                  <input required type="date" min={offer.startsOn || undefined} className={input} value={offer.endsOn} onChange={(e) => updateOffer({ endsOn: e.target.value })} />
                </label>
              </div>
            </>}
          </fieldset>}
          <details className="space-y-3 rounded-xl border border-line p-3">
            <summary className="cursor-pointer text-sm font-semibold">Product descriptions</summary>
            {catalog.map(({ id, name }) => <label key={id} className="block space-y-1 text-sm">{name}
              <input className={input} maxLength={240} value={display.descriptions[id] ?? ""} onChange={(e) => setDisplay({ ...display, descriptions: { ...display.descriptions, [id]: e.target.value } })} />
            </label>)}
          </details>
          <button disabled={pending} className={primary}>Save shop display</button>
        </form>
      </section>}

      <section aria-labelledby="links-h" className={card}>
        <h2 id="links-h" className="text-lg font-semibold">Links to your other shops</h2>
        <p className="text-sm text-muted">For merch you sell elsewhere (a print-on-demand site, for example). That site handles checkout, shipping and returns; Chairvana counts the clicks.</p>
        <form onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await saveLinks(rows.filter((x) => x.label.trim() || x.url.trim())); setMsg(r.ok ? (r.message ?? "Saved.") : r.error); }); }} className="space-y-2">
          {rows.map((r, i) => (
            <div key={i} className="grid gap-2 sm:grid-cols-[12rem_1fr_auto]">
              <input value={r.label} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} maxLength={60} placeholder="Name, e.g. Salon merch" aria-label={`Link ${i + 1} name`} className={input} />
              <input value={r.url} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} placeholder="https://…" aria-label={`Link ${i + 1} address`} type="url" className={input} />
              <span className="self-center text-xs text-muted">{links.find((l) => l.key === r.key)?.clicks ?? 0} clicks, 30 days</span>
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            {rows.length < 3 && <button type="button" onClick={() => setRows([...rows, { key: "", label: "", url: "" }])} className={btn}>Add a link</button>}
            <button disabled={pending} className={primary}>Save links</button>
          </div>
        </form>
      </section>

      <section aria-labelledby="shopify-h" className={card}>
        <h2 id="shopify-h" className="text-lg font-semibold">Shopify</h2>
        <p className="text-sm text-muted">Already selling on Shopify? Connect it to show your Shopify products here. Shopify keeps handling checkout, payments, taxes and orders, and each product has one place where its stock is counted.</p>
        {!shopify.available ? (
          <p className="text-sm">Coming soon: Chairvana&apos;s Shopify app is waiting on approval.</p>
        ) : shopify.connection ? (
          <div className="space-y-2 text-sm">
            <p><span className="font-semibold">{shopify.connection.domain}</span> · {shopify.connection.status === "active" ? "Connected" : shopify.connection.status === "uninstalled" ? "Removed in Shopify" : "Needs attention"}{shopify.connection.detail ? ` · ${shopify.connection.detail}` : ""}</p>
            {shopify.isOwner && <button disabled={pending} onClick={() => start(async () => { const r = await disconnectShopify(); setMsg(r.ok ? (r.message ?? "Done.") : r.error); })} className={btn}>Disconnect</button>}
          </div>
        ) : shopify.isOwner ? (
          <form action="/api/shopify/install" method="get" className="flex flex-wrap gap-2">
            <label className="flex-1"><span className="sr-only">Your Shopify store address</span><input name="shop" required value={shop} onChange={(e) => setShop(e.target.value)} placeholder="your-store.myshopify.com" className={input} /></label>
            <button className={primary}>Connect</button>
          </form>
        ) : <p className="text-sm">Ask the owner to connect Shopify.</p>}
      </section>

      <section aria-labelledby="program-h" className={card}>
        <h2 id="program-h" className="text-lg font-semibold">Hairvana products</h2>
        {program === null ? (
          <p className="text-sm text-muted">Sell Hairvana products in your shop with no inventory. Hairvana ships to your client and pays you the difference monthly. <Link href="/app/settings/store/hairvana" className="font-semibold text-foreground underline">Choose products and prices</Link></p>
        ) : program.length === 0 ? <p className="text-sm text-muted">No program products yet.</p> : (
          <ul className="divide-y divide-line text-sm">
            {program.map((p) => (
              <li key={p.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span>{p.name}</span>
                <span className="text-muted">{p.consumer ? `Minimum ${money(p.min)}${p.advertised ? ` · usually ${money(p.advertised)}` : ""}` : "Professional only"}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
