"use client";

/* eslint-disable @next/next/no-img-element -- catalog photos from storage */
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import QRCode from "@/components/QRCode";
import type { ShopProduct } from "@/lib/hairvana/server";
import { kioskCatalog, kioskFindPickup, kioskPickedUp, kioskPlace, kioskQuote, kioskSignIn, kioskSignOut, pairKiosk } from "./actions";

type Screen = "home" | "signin" | "shop" | "checkout" | "pay" | "done" | "pickup" | "found" | "collected";
type Found = { id: string; number: number; salon: string; locker: string | null; lines: { name: string; qty: number }[] };
const IDLE_MS = 120_000;
const money = (c: number) => `$${(c / 100).toFixed(2)}`;
const big = "min-h-16 rounded-2xl px-6 text-lg font-semibold disabled:opacity-50";
const primary = `${big} bg-foreground text-background`;
const ghost = `${big} border-2 border-line`;
const input = "w-full rounded-2xl border-2 border-line bg-background px-5 py-4 text-2xl tracking-wide";

export default function HvKiosk({ paired, name }: { paired: boolean; name: string }) {
  const [screen, setScreen] = useState<Screen>("home");
  const [err, setErr] = useState("");
  const [busy, start] = useTransition();
  const [code, setCode] = useState("");
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [salon, setSalon] = useState("");
  const [products, setProducts] = useState<ShopProduct[]>([]);
  const [canTerms, setCanTerms] = useState(false);
  const [canCard, setCanCard] = useState(false);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [q, setQ] = useState("");
  const [fulfillment, setFulfillment] = useState<"pickup" | "ship">("pickup");
  const [quote, setQuote] = useState<Awaited<ReturnType<typeof kioskQuote>> | null>(null);
  const [who, setWho] = useState("");
  const [placed, setPlaced] = useState<{ number: number; payUrl?: string } | null>(null);
  const [found, setFound] = useState<Found | null>(null);
  const idle = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reset = useCallback(() => {
    void kioskSignOut();
    setScreen("home"); setErr(""); setCode(""); setPhone(""); setPin(""); setSalon(""); setProducts([]); setCart({}); setQ(""); setQuote(null); setWho(""); setPlaced(null); setFound(null);
  }, []);
  useEffect(() => {
    const touch = () => { if (idle.current) clearTimeout(idle.current); idle.current = setTimeout(reset, IDLE_MS); };
    touch();
    window.addEventListener("pointerdown", touch);
    window.addEventListener("keydown", touch);
    return () => { window.removeEventListener("pointerdown", touch); window.removeEventListener("keydown", touch); if (idle.current) clearTimeout(idle.current); };
  }, [reset]);

  const sizes = useMemo(() => new Map(products.flatMap((p) => p.sizes.map((s) => [s.id, { p, s }] as const))), [products]);
  const lines = Object.entries(cart).filter(([id, n]) => n > 0 && sizes.has(id)).map(([id, n]) => ({ ...sizes.get(id)!, qty: n }));
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = products.filter((p) => words.every((w) => `${p.brand} ${p.name} ${p.category}`.toLowerCase().includes(w))).slice(0, 60);
  const add = (id: string, d: number) => setCart((c) => ({ ...c, [id]: Math.max(0, Math.min(99, (c[id] ?? 0) + d)) }));

  if (!paired) return (
    <Shell title="Set up this kiosk">
      <p className="text-lg text-muted">Enter the 6-digit pairing code from Chairvana HQ (Warehouse → Kiosks).</p>
      <input className={input} inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} aria-label="Pairing code" />
      {err && <p role="alert" className="text-lg text-red-700 dark:text-red-300">{err}</p>}
      <button className={primary} disabled={busy || code.length !== 6} onClick={() => start(async () => { const r = await pairKiosk(code); if (!r.ok) return setErr(r.error); window.location.reload(); })}>Set up</button>
    </Shell>
  );

  if (screen === "home") return (
    <Shell title="Welcome to Hairvana" sub={name}>
      <div className="grid gap-4 sm:grid-cols-2">
        <button className="min-h-48 rounded-3xl bg-foreground p-6 text-left text-background" onClick={() => setScreen("signin")}><span className="block text-3xl font-semibold">Order supplies</span><span className="mt-2 block text-lg opacity-80">Shop at your salon&apos;s prices</span></button>
        <button className="min-h-48 rounded-3xl border-2 border-line p-6 text-left" onClick={() => setScreen("pickup")}><span className="block text-3xl font-semibold">Pick up an order</span><span className="mt-2 block text-lg text-muted">Enter your pickup code</span></button>
      </div>
    </Shell>
  );

  if (screen === "signin") return (
    <Shell title="Sign in for your salon" back={reset}>
      <label className="block text-lg">Salon phone number<input className={input} inputMode="tel" autoComplete="off" value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
      <label className="block text-lg">Kiosk PIN<input className={input} type="password" inputMode="numeric" maxLength={6} autoComplete="off" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} /></label>
      <p className="text-muted">Your salon owner sets the kiosk PIN in Chairvana under Supplies → Account.</p>
      {err && <p role="alert" className="text-lg text-red-700 dark:text-red-300">{err}</p>}
      <button className={primary} disabled={busy || !phone || pin.length < 4} onClick={() => start(async () => {
        setErr("");
        const r = await kioskSignIn(phone, pin);
        if (!r.ok) return setErr(r.error);
        const c = await kioskCatalog();
        if (!c.ok) return setErr(c.error);
        setSalon(c.salon); setProducts(c.products); setCanTerms(c.terms); setCanCard(c.card); setPin(""); setScreen("shop");
      })}>{busy ? "Signing in…" : "Sign in"}</button>
    </Shell>
  );

  if (screen === "shop") return (
    <Shell title={salon} sub="Ordering supplies" back={reset} backLabel="Sign out">
      <input className={input} placeholder="Search products" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search products" />
      <ul className="grid gap-3 sm:grid-cols-2">
        {shown.map((p) => (
          <li key={p.id} className="flex gap-3 rounded-2xl border-2 border-line bg-surface p-3">
            {p.photo ? <img src={p.photo} alt="" className="size-24 shrink-0 rounded-xl bg-background object-contain" /> : <div className="size-24 shrink-0 rounded-xl bg-background" />}
            <div className="min-w-0 flex-1 space-y-2">
              <p className="text-sm text-muted">{p.brand}</p>
              <p className="text-lg font-semibold leading-tight">{p.name}</p>
              {p.sizes.map((s) => (
                <div key={s.id} className="flex items-center gap-2">
                  <span className="flex-1">{s.label || "Each"} · <strong>{money(s.price)}</strong></span>
                  {cart[s.id] ? <>
                    <button aria-label={`One fewer ${p.name} ${s.label}`} className="size-12 rounded-xl border-2 border-line text-2xl" onClick={() => add(s.id, -1)}>−</button>
                    <span className="w-8 text-center text-lg tabular-nums">{cart[s.id]}</span>
                    <button aria-label={`One more ${p.name} ${s.label}`} className="size-12 rounded-xl border-2 border-line text-2xl" onClick={() => add(s.id, 1)}>+</button>
                  </> : <button className="min-h-12 rounded-xl bg-foreground px-4 font-semibold text-background" onClick={() => add(s.id, 1)}>Add</button>}
                </div>
              ))}
            </div>
          </li>
        ))}
      </ul>
      {lines.length > 0 && (
        <div className="sticky bottom-4 flex items-center justify-between gap-3 rounded-2xl bg-foreground p-4 text-background shadow-lg">
          <span className="text-lg">{lines.reduce((a, l) => a + l.qty, 0)} items · {money(lines.reduce((a, l) => a + l.s.price * l.qty, 0))}</span>
          <button className="min-h-14 rounded-xl bg-background px-6 text-lg font-semibold text-foreground" onClick={() => start(async () => { setErr(""); const r = await kioskQuote(lines.map((l) => ({ variantId: l.s.id, qty: l.qty })), fulfillment); if (!r.ok) { setErr(r.error); return reset(); } setQuote(r); setScreen("checkout"); })}>Check out</button>
        </div>
      )}
    </Shell>
  );

  if (screen === "checkout" && quote?.ok) {
    const requote = (f: "pickup" | "ship") => { setFulfillment(f); start(async () => { const r = await kioskQuote(lines.map((l) => ({ variantId: l.s.id, qty: l.qty })), f); if (r.ok) setQuote(r); }); };
    const place = (pay: "terms" | "card") => start(async () => {
      setErr("");
      const r = await kioskPlace({ cart: lines.map((l) => ({ variantId: l.s.id, qty: l.qty })), fulfillment, pay, name: who, note: "" });
      if (!r.ok) return setErr(r.error);
      setPlaced(r); setScreen(r.payUrl ? "pay" : "done");
    });
    return (
      <Shell title="Check out" sub={salon} back={() => setScreen("shop")} backLabel="Keep shopping">
        <div className="grid gap-3 sm:grid-cols-2">
          <button className={fulfillment === "pickup" ? primary : ghost} onClick={() => requote("pickup")}>Pick up here</button>
          <button className={fulfillment === "ship" ? primary : ghost} disabled={!quote.shipTo} onClick={() => requote("ship")}>Ship to my salon</button>
        </div>
        <ul className="divide-y divide-line rounded-2xl border-2 border-line bg-surface px-4 text-lg">
          {lines.map((l) => <li key={l.s.id} className="flex justify-between py-2"><span>{l.qty} × {l.p.name} {l.s.label}</span><span className="tabular-nums">{money(l.s.price * l.qty)}</span></li>)}
          {quote.shipping > 0 && <li className="flex justify-between py-2"><span>Shipping</span><span>{money(quote.shipping)}</span></li>}
          {quote.tax > 0 && <li className="flex justify-between py-2"><span>Tax</span><span>{money(quote.tax)}</span></li>}
          {quote.credit > 0 && <li className="flex justify-between py-2"><span>Account credit</span><span>−{money(quote.credit)}</span></li>}
          <li className="flex justify-between py-3 text-xl font-semibold"><span>Total</span><span className="tabular-nums">{money(quote.total)}</span></li>
        </ul>
        {quote.problems.map((p) => <p key={p} className="text-lg text-amber-700 dark:text-amber-300">{p}</p>)}
        <label className="block text-lg">Your name<input className={input} value={who} onChange={(e) => setWho(e.target.value)} autoComplete="off" /></label>
        {err && <p role="alert" className="text-lg text-red-700 dark:text-red-300">{err}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          {(canTerms || quote.total === 0) && <button className={primary} disabled={busy || !!quote.problems.length || (!quote.terms && quote.total > 0)} onClick={() => place("terms")}>{quote.total === 0 ? "Place order" : "Put it on our account"}</button>}
          {canCard && quote.total > 0 && <button className={canTerms ? ghost : primary} disabled={busy || !!quote.problems.length} onClick={() => place("card")}>Pay by card on my phone</button>}
        </div>
        {canTerms && !quote.terms && quote.total > 0 && <p className="text-muted">{quote.termsWhy}</p>}
      </Shell>
    );
  }

  if (screen === "pay" && placed?.payUrl) return (
    <Shell title={`Order #${placed.number}`} sub="Scan to pay on your phone">
      <div className="mx-auto w-fit rounded-3xl bg-white p-6"><QRCode text={placed.payUrl} className="size-72" label="Scan to pay" /></div>
      <p className="text-center text-lg text-muted">Open your camera and scan. We start packing as soon as it&apos;s paid.</p>
      <button className={primary} onClick={reset}>Done</button>
    </Shell>
  );

  if (screen === "done" && placed) return (
    <Shell title="Thank you!" sub={`Order #${placed.number}`}>
      <p className="text-xl">{fulfillment === "pickup" ? "We're packing it now. You'll get a pickup code by email when it's ready, usually within the hour." : "It ships to your salon. You'll get tracking by email."}</p>
      <button className={primary} onClick={reset}>Done</button>
    </Shell>
  );

  if (screen === "pickup") return (
    <Shell title="Pick up an order" back={reset}>
      <label className="block text-lg">Pickup code<input className={`${input} text-center text-4xl tracking-[0.4em]`} inputMode="numeric" maxLength={6} autoComplete="off" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} /></label>
      <p className="text-muted">It&apos;s in the &ldquo;ready for pickup&rdquo; email or text from Hairvana.</p>
      {err && <p role="alert" className="text-lg text-red-700 dark:text-red-300">{err}</p>}
      <button className={primary} disabled={busy || code.length !== 6} onClick={() => start(async () => { setErr(""); const r = await kioskFindPickup(code); if (!r.ok) return setErr(r.error); setFound(r.order); setScreen("found"); })}>Find my order</button>
    </Shell>
  );

  if (screen === "found" && found) return (
    <Shell title={found.locker ? `Locker ${found.locker}` : "At the counter"} sub={`${found.salon} · order #${found.number}`}>
      <p className="text-xl">{found.locker ? `Your order is in locker ${found.locker}.` : "Your order is ready at the pickup counter."}</p>
      <ul className="rounded-2xl border-2 border-line bg-surface p-4 text-lg">{found.lines.map((l) => <li key={l.name}>{l.qty} × {l.name}</li>)}</ul>
      {err && <p role="alert" className="text-lg text-red-700 dark:text-red-300">{err}</p>}
      <button className={primary} disabled={busy} onClick={() => start(async () => { const r = await kioskPickedUp(found.id, code); if (!r.ok) return setErr(r.error); setScreen("collected"); })}>I&apos;ve got it</button>
      <button className={ghost} onClick={reset}>Cancel</button>
    </Shell>
  );

  if (screen === "collected") return (
    <Shell title="All set!" sub="Thanks for stopping by">
      <button className={primary} onClick={reset}>Done</button>
    </Shell>
  );

  return <Shell title="Something went wrong"><button className={primary} onClick={reset}>Start over</button></Shell>;
}

function Shell({ title, sub, back, backLabel = "Back", children }: { title: string; sub?: string; back?: () => void; backLabel?: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto min-h-dvh max-w-4xl space-y-6 p-6 sm:p-10">
      <header className="flex items-start justify-between gap-4">
        <div><p className="text-sm font-semibold uppercase tracking-widest text-muted">Hairvana</p><h1 className="text-4xl font-semibold">{title}</h1>{sub && <p className="mt-1 text-lg text-muted">{sub}</p>}</div>
        {back && <button className="min-h-14 rounded-2xl border-2 border-line px-5 text-lg font-semibold" onClick={back}>{backLabel}</button>}
      </header>
      {children}
    </main>
  );
}
