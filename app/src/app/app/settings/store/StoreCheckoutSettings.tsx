"use client";

import { useState, useTransition } from "react";
import { PRODUCT_DELIVERY, productDelivery, type CheckoutSettings, type PickupPayment, type ProductDelivery } from "@/lib/store/checkout";
import { connectStorePayments, saveCheckoutSettings, saveProductDelivery } from "./actions";

const input = "w-full rounded-lg border border-line bg-background px-3 py-2.5 text-base";

export default function StoreCheckoutSettings({ initial, products, stripe, stripeReturn }: {
  initial: CheckoutSettings;
  products: { id: string; name: string; delivery: ProductDelivery }[];
  stripe: { configured: boolean; connected: boolean; ready: boolean; live: boolean; owner: boolean };
  stripeReturn: boolean;
}) {
  const [form, setForm] = useState(initial);
  const [itemOptions, setItemOptions] = useState<Record<string, ProductDelivery>>({});
  const [message, setMessage] = useState("");
  const [deliveryMessage, setDeliveryMessage] = useState("");
  const [pending, start] = useTransition();

  return <section aria-labelledby="checkout-settings" className="space-y-4 rounded-2xl border border-line bg-surface p-4">
    <h2 id="checkout-settings" className="text-lg font-semibold">Checkout and delivery</h2>
    <div className="space-y-2 rounded-xl border border-line p-3 text-sm">
      <h3 className="font-semibold">Online card payments</h3>
      <p>{stripe.ready ? (stripe.live ? "Stripe is ready." : "Stripe is connected in test mode.") : stripe.connected ? "Finish Stripe setup to accept online payments." : "Connect Stripe to accept online payments and ship orders."}</p>
      {!stripe.configured && <p className="text-muted">Online payments are unavailable until Chairvana configures Stripe for store checkout.</p>}
      {stripeReturn && !stripe.ready && <p className="text-muted">Stripe setup is incomplete. Open Stripe setup to continue.</p>}
      {stripe.owner && stripe.configured && !stripe.ready && <button type="button" className="staff-control" disabled={pending} onClick={() => start(async () => {
        const result = await connectStorePayments();
        if (result.ok) window.location.assign(result.url);
        else setMessage(result.error);
      })}>{stripe.connected ? "Continue Stripe setup" : "Connect Stripe"}</button>}
    </div>
    <form className="space-y-3" onSubmit={(event) => {
      event.preventDefault();
      start(async () => {
        const result = await saveCheckoutSettings(form);
        setMessage(result.ok ? result.message ?? "Saved." : result.error);
      });
    }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1 text-sm">Payment for pickup
          <select className={input} value={form.pickupPayment} onChange={(event) => setForm({ ...form, pickupPayment: event.target.value as PickupPayment })}>
            <option value="at_pickup">Pay at the salon</option>
            <option value="online" disabled={!stripe.ready}>Pay online when ordering</option>
            <option value="choice" disabled={!stripe.ready}>Customer chooses when to pay</option>
          </select>
        </label>
        <label className="block space-y-1 text-sm">Unpaid pickup hold (days)
          <input type="number" min="1" max="30" required className={input} value={form.holdDays || ""} onChange={(event) => setForm({ ...form, holdDays: Number(event.target.value) })} />
        </label>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="size-5" checked={form.shippingEnabled} disabled={!stripe.ready && !form.shippingEnabled}
          onChange={(event) => setForm({ ...form, shippingEnabled: event.target.checked })} />
        Ship to U.S. addresses
      </label>
      {form.shippingEnabled && <div className="space-y-2">
        <p className="text-sm text-muted">Shipping orders are prepaid. Set a base price and a price per extra unit. Enter $0 for free shipping.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1 text-sm">Base shipping ($)
            <input type="number" required step="0.01" min="0" max="999.99" className={input} key={initial.shippingBaseCents}
              defaultValue={(form.shippingBaseCents / 100).toFixed(2)} onChange={(event) => setForm({ ...form, shippingBaseCents: Math.round(Number(event.target.value) * 100) })} />
          </label>
          <label className="block space-y-1 text-sm">Per additional unit ($)
            <input type="number" required step="0.01" min="0" max="999.99" className={input} key={initial.shippingExtraCents}
              defaultValue={(form.shippingExtraCents / 100).toFixed(2)} onChange={(event) => setForm({ ...form, shippingExtraCents: Math.round(Number(event.target.value) * 100) })} />
          </label>
        </div>
      </div>}
      <button className="staff-primary" disabled={pending}>Save checkout settings</button>
    </form>
    {message && <p role="status" className="text-sm font-semibold">{message}</p>}
    {products.length > 0 && <details className="space-y-3 rounded-xl border border-line p-3">
      <summary className="cursor-pointer text-sm font-semibold">Delivery by product ({products.length})</summary>
      <ul className="divide-y divide-line">
        {products.map((product) => <li key={product.id} className="grid items-end gap-2 py-2 sm:grid-cols-[minmax(0,1fr)_auto]">
          <label className="block text-sm">{product.name}
            <select className={input} value={itemOptions[product.id] ?? product.delivery} onChange={(event) => setItemOptions({
              ...itemOptions, [product.id]: productDelivery(event.target.value),
            })}>
              {PRODUCT_DELIVERY.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <button type="button" className="staff-control" disabled={pending || !itemOptions[product.id] || itemOptions[product.id] === product.delivery}
            onClick={() => start(async () => {
              const result = await saveProductDelivery(product.id, itemOptions[product.id]);
              setDeliveryMessage(result.ok ? `${product.name}: delivery saved.` : result.error);
            })}>Save delivery</button>
        </li>)}
      </ul>
      {deliveryMessage && <p role="status" className="text-sm">{deliveryMessage}</p>}
    </details>}
  </section>;
}
