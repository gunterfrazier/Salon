"use client";

/* eslint-disable @next/next/no-img-element -- product photos from storage */
import { useEffect, useRef, useState } from "react";
import QRCode from "@/components/QRCode";

export type KioskItem = { id: string; name: string; brand: string; size: string; priceCents: number; photo: string | null; description: string; source: "salon" | "hairvana"; inStock: boolean };
const money = (c: number) => `$${(c / 100).toFixed(2)}`;
const IDLE_MS = 60_000;

/** A product display tablet in the salon: browse, then scan to buy on your own phone (no typing on a shared screen). */
export default function ShopKiosk({ salon, shopUrl, items, footer }: { salon: string; shopUrl: string; items: KioskItem[]; footer: React.ReactNode }) {
  const [open, setOpen] = useState<KioskItem | null>(null);
  const [tab, setTab] = useState<"all" | "salon" | "hairvana">("all");
  const idle = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const touch = () => { if (idle.current) clearTimeout(idle.current); idle.current = setTimeout(() => { setOpen(null); setTab("all"); window.scrollTo({ top: 0 }); }, IDLE_MS); };
    touch();
    window.addEventListener("pointerdown", touch);
    return () => { window.removeEventListener("pointerdown", touch); if (idle.current) clearTimeout(idle.current); };
  }, []);
  const both = items.some((i) => i.source === "salon") && items.some((i) => i.source === "hairvana");
  const shown = items.filter((i) => tab === "all" || i.source === tab);

  if (open) {
    const url = open.source === "hairvana" ? `${shopUrl}#ships-direct` : shopUrl;
    return (
      <main className="mx-auto grid min-h-dvh max-w-4xl gap-8 p-8 sm:grid-cols-2 sm:items-center">
        <div>{open.photo ? <img src={open.photo} alt={open.name} className="aspect-square w-full rounded-3xl bg-surface object-contain" /> : <div className="aspect-square w-full rounded-3xl bg-surface" />}</div>
        <div className="space-y-4">
          <p className="text-lg text-muted">{open.brand}</p>
          <h1 className="font-display text-4xl">{open.name}</h1>
          {open.size && <p className="text-lg text-muted">{open.size}</p>}
          <p className="text-3xl font-semibold">{money(open.priceCents)}</p>
          {open.description && <p className="text-lg">{open.description}</p>}
          {open.source === "salon" ? <p className="text-lg">{open.inStock ? "In stock here. Ask at the front desk, or scan to order on your phone." : "Ask at the front desk about this one."}</p>
            : <p className="text-lg">Shipped to your door by our partner Hairvana. Scan to order on your phone.</p>}
          {(open.source === "hairvana" || open.inStock) && <div className="w-fit rounded-3xl bg-white p-5"><QRCode text={url} className="size-56" label={`Scan to buy ${open.name}`} /></div>}
          <button onClick={() => setOpen(null)} className="min-h-14 rounded-2xl border-2 border-line px-6 text-lg font-semibold">Back to products</button>
        </div>
      </main>
    );
  }
  return (
    <main className="mx-auto min-h-dvh max-w-6xl space-y-6 p-6 sm:p-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-lg text-muted">{salon}</p><h1 className="font-display text-4xl">Take the salon home</h1><p className="text-lg text-muted">Tap a product to learn more and buy it on your phone.</p></div>
        <div className="flex items-center gap-3 rounded-3xl bg-white p-3"><QRCode text={shopUrl} className="size-24" label="Scan for our online store" /><span className="max-w-28 text-sm text-neutral-800">Scan for our whole store</span></div>
      </header>
      {both && <nav className="flex gap-2">{([["all", "Everything"], ["salon", "In the salon"], ["hairvana", "Shipped to you"]] as const).map(([k, l]) => <button key={k} onClick={() => setTab(k)} aria-pressed={tab === k} className={`min-h-12 rounded-full px-5 text-lg font-semibold ${tab === k ? "bg-foreground text-background" : "border-2 border-line"}`}>{l}</button>)}</nav>}
      {!shown.length && <p className="text-lg text-muted">No products to show yet.</p>}
      <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
        {shown.map((i) => (
          <li key={`${i.source}-${i.id}`}>
            <button onClick={() => setOpen(i)} className="flex h-full w-full flex-col overflow-hidden rounded-3xl border-2 border-line bg-surface text-left">
              {i.photo ? <img src={i.photo} alt="" loading="lazy" className="aspect-square w-full bg-background object-contain" /> : <div className="aspect-square w-full bg-background" />}
              <span className="flex flex-1 flex-col p-4"><span className="text-sm text-muted">{i.brand}</span><span className="text-lg font-semibold leading-tight">{i.name}</span><span className="mt-auto pt-2 text-lg">{money(i.priceCents)}</span></span>
            </button>
          </li>
        ))}
      </ul>
      <footer className="pt-4">{footer}</footer>
    </main>
  );
}
