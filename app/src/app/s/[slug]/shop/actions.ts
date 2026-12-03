"use server";

import { loadSalonProfile } from "@/lib/data/salon-profile";
import { cleanShippingAddress, pickupPaymentChoices, readCheckoutSettings } from "@/lib/store/checkout";
import { reserveOrder, type OrderInput } from "@/lib/store/server";
import { getPaymentOrder, getStorePaymentAccount, openOrderPayment, storeAccountReady, StoreCheckoutExpired } from "@/lib/store/stripe";
import { createAdminClient } from "@/lib/supabase/admin";

export async function placeOrder(slug: string, input: OrderInput) {
  const salon = await loadSalonProfile(slug);
  if (!salon?.shopOpen) return { ok: false as const, error: "This shop isn't open right now." };
  // The public Intensity demo must never reserve inventory or open a payment session.
  if (salon.slug === "intensity-salon") return { ok: false as const, error: "This is a demonstration store. No real orders or payments are accepted." };
  const db = createAdminClient();
  const settings = salon.checkout ?? readCheckoutSettings(null);
  const stripeAccount = input.payment === "online" ? await getStorePaymentAccount(db, salon.id) : null;
  const destination = cleanShippingAddress({
    line1: salon.street, city: salon.city, state: salon.state, postal_code: salon.zip,
  });
  const address = input.fulfillment === "shipping" ? cleanShippingAddress(input.address) : null;
  if (input.fulfillment === "shipping") {
    if (!address) return { ok: false as const, error: "Enter a complete U.S. shipping address." };
    if (!settings.shippingEnabled || input.payment !== "online" || !stripeAccount) {
      return { ok: false as const, error: "Shipping isn't available right now.", refresh: true };
    }
  } else if (input.fulfillment !== "pickup"
      || !pickupPaymentChoices(settings, !!stripeAccount && !!destination).includes(input.payment)) {
    return { ok: false as const, error: "Check the available payment options and try again.", refresh: true };
  }
  if (stripeAccount && !await storeAccountReady(stripeAccount).catch(() => false)) {
    return { ok: false as const, error: "Online payments are unavailable right now. Try again later." };
  }
  if (input.fulfillment === "shipping" && !String(input.email ?? "").trim()) {
    return { ok: false as const, error: "Add an email address for your shipment." };
  }
  const order = await reserveOrder(db, salon.id, input, address, stripeAccount);
  if (!order.ok || input.payment !== "online") return order;
  try {
    const saved = await getPaymentOrder(db, order.id, salon.id);
    if (!saved) throw new Error("Order missing.");
    const url = await openOrderPayment(db, saved, salon.slug, destination);
    return { ...order, url };
  } catch (error) {
    if (error instanceof StoreCheckoutExpired) {
      return { ok: false as const, error: "That checkout expired. Start a new checkout.", refresh: true };
    }
    return { ok: false as const, error: "Couldn't open the payment page. You can retry this checkout." };
  }
}
