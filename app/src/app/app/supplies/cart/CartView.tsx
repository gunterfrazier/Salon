"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import { fmt } from "@/lib/hairvana/catalog";
import { placeSupplyOrder, quoteCart, type CartQuote } from "../actions";
import { readCart, writeCart, type CartItem } from "../cart-store";

const field = "mt-1 w-full rounded-xl border border-line bg-background px-3 py-2";

export default function CartView({ businessId, address, pickup, freeShipOver }: { businessId: string; address: Record<string, string>; pickup: { address: string; hours: string }; freeShipOver: number }) {
  const router = useRouter();
  const [items, setItems] = useState<CartItem[] | null>(null);
  const [how, setHow] = useState<"ship" | "pickup" | "delivery">("ship");
  const [addr, setAddr] = useState(address);
  const [note, setNote] = useState("");
  const [pay, setPay] = useState<"card" | "terms">("card");
  const [q, setQ] = useState<CartQuote | null>(null);
  const [err, setErr] = useState("");
  const [busy, start] = useTransition();
  useEffect(() => {
    const load = () => setItems(readCart(businessId));
    load();
  }, [businessId]);
  const refresh = useCallback((list: CartItem[], f: typeof how) => {
    start(async () => {
      const r = await quoteCart(list, f);
      if ("error" in r) return setErr(r.error);
      setQ(r);
      setPay((p) => (p === "terms" && !r.terms.ok ? "card" : p === "card" && !r.card && r.terms.ok ? "terms" : p));
    });
  }, []);
  useEffect(() => { if (items) refresh(items, how); }, [items, how, refresh]);
  const setQty = (variantId: string, qty: number) => { const next = (items ?? []).map((i) => (i.variantId === variantId ? { ...i, qty } : i)).filter((i) => i.qty > 0); writeCart(businessId, next); setItems(next); };

  if (!items) return null;
  if (!items.length) return <p className="rounded-2xl border border-line bg-surface p-4 text-sm text-muted">Your cart is empty. Add supplies from Shop.</p>;
  const place = () => start(async () => {
    setErr("");
    const r = await placeSupplyOrder({ cart: items, fulfillment: how, address: addr, note, pay });
    if (!r.ok) return setErr(r.error);
    writeCart(businessId, []);
    if (r.payUrl) window.location.href = r.payUrl;
    else router.push(`/app/supplies/orders/${r.id}?placed=1`);
  });
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_20rem]">
      <div className="space-y-4">
        <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
          {(q?.lines ?? []).map((l) => (
            <li key={l.variantId} className="flex flex-wrap items-center gap-3 p-3 text-sm">
              <span className="min-w-0 flex-1"><span className="font-semibold">{l.name}</span><span className="block text-xs text-muted">{l.sku} · {fmt(l.unit)} each{l.taxable ? "" : " · tax-exempt (resale)"}</span></span>
              <input aria-label={`Quantity of ${l.name}`} type="number" min={0} max={999} value={l.qty} onChange={(e) => setQty(l.variantId, Math.max(0, Math.min(999, Number(e.target.value) || 0)))} className="w-16 rounded-lg border border-line bg-background px-2 py-1.5" />
              <span className="w-20 text-right font-semibold tabular-nums">{fmt(l.line)}</span>
              <button aria-label={`Remove ${l.name}`} onClick={() => setQty(l.variantId, 0)} className="text-muted hover:text-foreground">×</button>
            </li>
          ))}
        </ul>
        {q?.problems.map((p) => <p key={p} role="alert" className="text-sm text-amber-700 dark:text-amber-300">{p}</p>)}

        <fieldset className="space-y-2 rounded-2xl border border-line bg-surface p-4 text-sm">
          <legend className="px-1 font-semibold">Delivery</legend>
          <label className="flex items-start gap-2"><input type="radio" name="how" className="mt-1" checked={how === "ship"} onChange={() => setHow("ship")} /><span>Ship to the salon<span className="block text-xs text-muted">Free over {fmt(freeShipOver)}.</span></span></label>
          {q?.localDelivery && <label className="flex items-start gap-2"><input type="radio" name="how" className="mt-1" checked={how === "delivery"} onChange={() => setHow("delivery")} /><span>Local delivery by Hairvana{q.deliveryOn && <span className="block text-xs text-muted">Next delivery: {new Date(`${q.deliveryOn}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" })}</span>}</span></label>}
          <label className="flex items-start gap-2"><input type="radio" name="how" className="mt-1" checked={how === "pickup"} onChange={() => setHow("pickup")} /><span>Pick up from Hairvana<span className="block text-xs text-muted">{[pickup.address, pickup.hours].filter(Boolean).join(" · ") || "We'll text you when it's ready."}</span></span></label>
          {how !== "pickup" && (
            <div className="grid gap-2 pt-2 sm:grid-cols-6">
              <label className="sm:col-span-6">Name on delivery<input className={field} value={addr.name ?? ""} onChange={(e) => setAddr({ ...addr, name: e.target.value })} /></label>
              <label className="sm:col-span-4">Street<input className={field} autoComplete="address-line1" value={addr.line1 ?? ""} onChange={(e) => setAddr({ ...addr, line1: e.target.value })} /></label>
              <label className="sm:col-span-2">Suite (optional)<input className={field} value={addr.line2 ?? ""} onChange={(e) => setAddr({ ...addr, line2: e.target.value })} /></label>
              <label className="sm:col-span-3">City<input className={field} value={addr.city ?? ""} onChange={(e) => setAddr({ ...addr, city: e.target.value })} /></label>
              <label className="sm:col-span-1">State<input className={field} maxLength={2} value={addr.state ?? ""} onChange={(e) => setAddr({ ...addr, state: e.target.value.toUpperCase() })} /></label>
              <label className="sm:col-span-2">ZIP<input className={field} inputMode="numeric" value={addr.postal_code ?? ""} onChange={(e) => setAddr({ ...addr, postal_code: e.target.value })} /></label>
            </div>
          )}
          <label className="block pt-2">Note for Hairvana (optional)<textarea className={field} rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        </fieldset>
      </div>

      <aside className="space-y-3">
        <div className="space-y-1 rounded-2xl border border-line bg-surface p-4 text-sm">
          <p className="flex justify-between"><span>Subtotal</span><span className="tabular-nums">{fmt(q?.subtotal)}</span></p>
          <p className="flex justify-between"><span>{how === "pickup" ? "Pickup" : how === "delivery" ? "Delivery" : "Shipping"}</span><span className="tabular-nums">{q ? (q.shipping ? fmt(q.shipping) : "Free") : "—"}</span></p>
          <p className="flex justify-between"><span>Sales tax</span><span className="tabular-nums">{fmt(q?.tax)}</span></p>
          {!!q?.credit && <p className="flex justify-between text-emerald-700 dark:text-emerald-300"><span>Account credit</span><span className="tabular-nums">−{fmt(q.credit)}</span></p>}
          <p className="flex justify-between border-t border-line pt-2 text-base font-semibold"><span>{q?.credit ? "To pay" : "Total"}</span><span className="tabular-nums">{fmt(q?.total)}</span></p>
        </div>
        {q?.total === 0 ? <p className="rounded-2xl border border-line bg-surface p-4 text-sm">Your account credit covers this order.</p> : (
        <fieldset className="space-y-2 rounded-2xl border border-line bg-surface p-4 text-sm">
          <legend className="px-1 font-semibold">Payment</legend>
          <label className={`flex items-start gap-2 ${q && !q.card ? "opacity-50" : ""}`}><input type="radio" name="pay" className="mt-1" disabled={!!q && !q.card} checked={pay === "card"} onChange={() => setPay("card")} /><span>Card or bank account<span className="block text-xs text-muted">{q && !q.card ? "Not available yet." : "Pay securely with Stripe."}</span></span></label>
          <label className={`flex items-start gap-2 ${q && !q.terms.ok ? "opacity-60" : ""}`}><input type="radio" name="pay" className="mt-1" disabled={!q?.terms.ok} checked={pay === "terms"} onChange={() => setPay("terms")} /><span>On account{q?.dueOn ? `, due ${new Date(`${q.dueOn}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}` : ""}<span className="block text-xs text-muted">{q?.terms.ok ? "We'll invoice your salon." : q?.terms.reason}</span></span></label>
        </fieldset>
        )}
        {err && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{err}</p>}
        <button disabled={busy || !q?.lines.length || (q?.total !== 0 && (pay === "card" ? !q?.card : !q?.terms.ok))} onClick={place} className="w-full rounded-full bg-foreground px-5 py-3 font-semibold text-background disabled:opacity-50">{busy ? "Working…" : q?.total === 0 || pay !== "card" ? "Place order" : "Continue to payment"}</button>
      </aside>
    </div>
  );
}
