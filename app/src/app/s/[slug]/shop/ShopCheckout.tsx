"use client";

import { productDisplayName } from "@/lib/store/apparel";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { money } from "@/lib/format";
import { PRODUCT_DELIVERY, shippingCents, supports, US_STATES, type CheckoutSettings, type Delivery, type PaymentChoice, type ShippingAddress } from "@/lib/store/checkout";
import type { ShopProduct } from "@/lib/store/rules";
import { placeOrder } from "./actions";

type Item = ShopProduct & { stock: { canBuy: boolean }; qty: number; regularCents: number | null };
type Reservation = { code: string; totalCents: number; expiresAt: string };

const input = "w-full rounded-lg border border-line bg-background px-3 py-2.5 text-base";
const emptyAddress: ShippingAddress = { line1: "", line2: "", city: "", state: "", postal_code: "", country: "US" };

export default function ShopCheckout({ items, slug, source, settings, pickupPayments, shipping, onPay, onReserved }: {
  items: Item[]; slug: string; source: string | null; settings: CheckoutSettings; pickupPayments: PaymentChoice[]; shipping: boolean;
  onPay: (orderId: string, orderedItems: string[]) => void; onReserved: (order: Reservation, orderedItems: string[]) => void;
}) {
  const demo = slug === "intensity-salon";
  const router = useRouter();
  const [selected, setSelected] = useState<Delivery>("pickup");
  const [choice, setChoice] = useState<PaymentChoice>("at_pickup");
  const [who, setWho] = useState({ name: "", phone: "", email: "" });
  const [address, setAddress] = useState(emptyAddress);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const last = useRef<{ key: string; id: string } | null>(null);
  const pickupItems = pickupPayments.length ? items.filter((p) => p.stock.canBuy && supports(p.delivery, "pickup")) : [];
  const shippingItems = shipping ? items.filter((p) => p.stock.canBuy && supports(p.delivery, "shipping")) : [];
  const fulfillment: Delivery = (selected === "pickup" && pickupItems.length) || !shippingItems.length ? "pickup" : "shipping";
  const lines = fulfillment === "pickup" ? pickupItems : shippingItems;
  const excluded = items.filter((p) => !lines.some((line) => line.id === p.id));
  const pay = fulfillment === "shipping" ? "online" : pickupPayments.includes(choice) ? choice : pickupPayments[0];
  const price = (p: Item) => fulfillment === "shipping" ? p.regularCents ?? p.priceCents : p.priceCents;
  const subtotal = lines.reduce((sum, p) => sum + price(p) * p.qty, 0);
  const freight = fulfillment === "shipping" ? shippingCents(settings, lines.reduce((sum, p) => sum + p.qty, 0)) : 0;
  const amount = subtotal + freight;

  return <section id="shop-checkout" aria-labelledby="checkout-heading" className="scroll-mt-4 space-y-4 rounded-2xl border border-line bg-surface p-4 sm:p-6">
    <h2 id="checkout-heading" className="font-display text-2xl">Checkout</h2>
    {lines.length === 0 ? <p role="status">The items in your bag are unavailable for checkout.</p> : <>
      {demo && <p className="rounded-xl border border-line p-3 text-sm text-muted">Demonstration only. No payment, reservation or shipment will occur. Do not enter real personal information.</p>}
      <fieldset className="flex flex-wrap gap-3">
        <legend className="font-semibold">Delivery</legend>
        {([["pickup", "Pick up at salon", pickupItems.length], ["shipping", "Ship to me", shippingItems.length]] as const)
          .filter(([, , count]) => count > 0).map(([value, title]) => <label key={value} className="staff-control cursor-pointer">
            <input type="radio" name="delivery" value={value} checked={fulfillment === value} onChange={() => { setSelected(value); setError(""); }} /> {title}
          </label>)}
      </fieldset>
      <ul className="divide-y divide-line text-sm">
        {lines.map((p) => <li key={p.id} className="flex justify-between gap-3 py-2">
          <span>{p.qty} × {productDisplayName(p)}<span className="block text-muted">{fulfillment === "pickup" ? "Pickup at salon" : "Shipping"}</span></span>
          <span className="tabular-nums">{money(price(p) * p.qty)}</span>
        </li>)}
      </ul>
      {excluded.length > 0 && <aside className="space-y-1 rounded-xl border border-line p-3 text-sm">
        <p className="font-semibold">Staying in your bag</p>
        <p>These items can’t go in this order. Choose another delivery method to check them out separately when it’s available.</p>
        <ul className="list-disc pl-5">{excluded.map((p) => <li key={p.id}>{productDisplayName(p)} · {p.stock.canBuy ? PRODUCT_DELIVERY.find(([value]) => value === p.delivery)?.[1] : "Unavailable"}</li>)}</ul>
      </aside>}
      <dl className="grid grid-cols-[1fr_auto] gap-1 border-y border-line py-3 text-sm tabular-nums">
        <dt>Items</dt><dd>{money(subtotal)}</dd>
        {fulfillment === "shipping" && <><dt>Shipping</dt><dd>{freight ? money(freight) : "Free"}</dd></>}
        <dt className="font-semibold">Total before tax</dt><dd className="font-semibold">{money(amount)}</dd>
      </dl>
      <form className="space-y-3" onSubmit={(event) => {
        event.preventDefault();
        if (!pay) return;
        setError("");
        if (demo) {
          onReserved({ code: "DEMO-" + crypto.randomUUID().slice(0, 8).toUpperCase(), totalCents: amount, expiresAt: new Date().toISOString() }, lines.map((p) => p.id));
          return;
        }
        start(async () => {
          const order = {
            items: lines.map((p) => ({ productId: p.id, qty: p.qty })), ...who, source, fulfillment, payment: pay,
            expectedTotal: amount, address: fulfillment === "shipping" ? address : null,
          };
          const key = JSON.stringify(order);
          if (last.current?.key !== key) last.current = { key, id: crypto.randomUUID() };
          const r = await placeOrder(slug, { ...order, requestId: last.current.id }).catch(() => ({
            ok: false as const, error: "Couldn't reach checkout. Try again.",
          }));
          if (!r.ok) {
            setError(r.error);
            if ("refresh" in r && r.refresh) { last.current = null; router.refresh(); }
          } else {
            const orderedItems = order.items.map((item) => item.productId);
            if ("url" in r && r.url) {
              onPay(r.id, orderedItems);
              window.location.assign(r.url);
            } else {
              last.current = null;
              onReserved(r, orderedItems);
            }
          }
        });
      }}>
        {fulfillment === "pickup" && pickupPayments.length > 1 && <fieldset className="flex flex-wrap gap-3">
          <legend className="font-semibold">Payment</legend>
          {pickupPayments.map((value) => <label key={value} className="staff-control cursor-pointer">
            <input type="radio" name="payment" checked={pay === value} onChange={() => setChoice(value)} /> {value === "online" ? "Pay online" : "Pay at pickup"}
          </label>)}
        </fieldset>}
        <p className="text-sm text-muted">{demo ? "Your selection is simulated; no card information is needed." : pay === "at_pickup"
          ? `Pay at the salon. The order is held for ${settings.holdDays} day${settings.holdDays === 1 ? "" : "s"}.`
          : "Pay online by card. You’ll review any applicable tax before payment."}</p>
        {!demo && <><label className="block text-sm">Name<input required autoComplete="name" className={input} maxLength={80} value={who.name}
          onChange={(e) => setWho({ ...who, name: e.target.value })} /></label>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="block text-sm">Mobile number<input type="tel" autoComplete="tel" className={input} value={who.phone}
            onChange={(e) => setWho({ ...who, phone: e.target.value })} /></label>
          <label className="block text-sm">Email<input type="email" required={fulfillment === "shipping"} autoComplete="email" className={input} value={who.email}
            onChange={(e) => setWho({ ...who, email: e.target.value })} /></label>
        </div>
        {fulfillment === "pickup" && <p className="text-sm text-muted">Enter a mobile number or email so the salon can reach you.</p>}
        {fulfillment === "shipping" && <fieldset className="space-y-2">
          <legend className="font-semibold">U.S. shipping address</legend>
          <label className="block text-sm">Street address<input required autoComplete="shipping address-line1" maxLength={160} className={input}
            value={address.line1} onChange={(e) => setAddress({ ...address, line1: e.target.value })} /></label>
          <label className="block text-sm">Apartment or suite (optional)<input autoComplete="shipping address-line2" maxLength={100} className={input}
            value={address.line2} onChange={(e) => setAddress({ ...address, line2: e.target.value })} /></label>
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="block text-sm">City<input required autoComplete="shipping address-level2" maxLength={100} className={input}
              value={address.city} onChange={(e) => setAddress({ ...address, city: e.target.value })} /></label>
            <label className="block text-sm">State<select required autoComplete="shipping address-level1" className={input}
              value={address.state} onChange={(e) => setAddress({ ...address, state: e.target.value })}>
              <option value="">Choose state</option>
              {US_STATES.map((state) => <option key={state}>{state}</option>)}
            </select></label>
            <label className="block text-sm">ZIP code<input required autoComplete="shipping postal-code" inputMode="numeric" maxLength={10} pattern="[0-9]{5}(-[0-9]{4})?" className={input}
              value={address.postal_code} onChange={(e) => setAddress({ ...address, postal_code: e.target.value })} /></label>
          </div>
        </fieldset>}
        </>}
        {error && <p role="alert" className="text-sm font-semibold">{error}</p>}
        <button disabled={pending || !pay} className="booking-continue w-full rounded-xl px-5 py-3 font-semibold disabled:opacity-60">
          {demo ? "Complete demo order" : pending ? "Checking your order…" : pay === "online" ? "Continue to card payment" : "Reserve and pay at pickup"}
        </button>
      </form>
    </>}
  </section>;
}
