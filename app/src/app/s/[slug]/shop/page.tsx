import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { accentStyle } from "@/lib/branding";
import { loadSalonProfile } from "@/lib/data/salon-profile";
import { cleanShippingAddress, pickupPaymentChoices, readCheckoutSettings, supports } from "@/lib/store/checkout";
import { getStorePaymentAccount } from "@/lib/store/stripe";
import { cleanMerchandising } from "@/lib/store/merchandising";
import { featuredBookingOffer } from "@/lib/promo/server";
import { todayIn } from "@/lib/time/zone";
import PublicOffer from "../PublicOffer";
import { stockLabel } from "@/lib/store/rules";
import { shopProducts } from "@/lib/store/server";
import { createAdminClient } from "@/lib/supabase/admin";
import ShopView from "./ShopView";
import DirectShop from "./DirectShop";
import { confirmDirectOrder } from "./direct-actions";
import { directStorefront } from "@/lib/hairvana/store-server";
import { loadSettings } from "@/lib/hairvana/server";
import { intensityDemoProducts, intensityDemoDescriptions } from "@/lib/store/intensity-demo-catalog";

import { retroRivieraDemoProducts, retroRivieraDemoDescriptions } from "@/lib/store/retro-riviera-demo-catalog";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ from?: string; ordered?: string; direct?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const s = await loadSalonProfile((await params).slug);
  return { title: s ? `Shop · ${s.name}` : "Shop" };
}

/** The salon's online store: order products, pick them up and pay at the salon. */
export default async function ShopPage({ params, searchParams }: Props) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const s = await loadSalonProfile(slug);
  if (!s || !s.shopOpen) notFound();
  const db = createAdminClient();
  const [products, bookingOffer, paymentAccount, direct, hv, directDone] = await Promise.all([
    shopProducts(db, s.id, s.slug === "intensity-salon"),
    s.bookingOpen && s.marketingEnabled && s.stylists.length
      ? featuredBookingOffer(db, s.id, todayIn(s.timezone), { showcase: true })
      : null,
    s.slug === "intensity-salon" ? null : getStorePaymentAccount(db, s.id),
    s.slug === "intensity-salon" ? Promise.resolve([]) : directStorefront(db, s.id),
    loadSettings(db),
    typeof sp.direct === "string" ? confirmDirectOrder(s.slug, sp.direct) : Promise.resolve(null),
  ]);
  const demo = s.slug === "intensity-salon";
  const checkout = demo ? readCheckoutSettings({ pickupPayment: "choice", holdDays: 3, shippingEnabled: true, shippingBaseCents: 795, shippingExtraCents: 150 }) : s.checkout ?? readCheckoutSettings(null);
  const pickupAddress = cleanShippingAddress({ line1: s.street, city: s.city, state: s.state, postal_code: s.zip });
  const pickupPayments = pickupPaymentChoices(checkout, demo || (!!paymentAccount && !!pickupAddress));
  const shipping = checkout.shippingEnabled && (demo || !!paymentAccount);
  const baseMerchandising = s.merchandising ?? cleanMerchandising(null);
  const merchandising = demo ? { ...baseMerchandising, descriptions: { ...baseMerchandising.descriptions, ...intensityDemoDescriptions, ...retroRivieraDemoDescriptions } } : baseMerchandising;
  const today = todayIn(s.timezone);
  const offer = merchandising.retailOffer;
  const active = offer && offer.startsOn <= today && offer.endsOn >= today ? offer : null;
  const catalog = (demo ? [...intensityDemoProducts(), ...retroRivieraDemoProducts(), ...products] : products).map((p) => {
    const stock = stockLabel(p.available);
    const discount = active && pickupPayments.length && supports(p.delivery, "pickup") && p.group === active.group ? Math.round(p.priceCents * active.percent / 100) : 0;
    const availableDelivery = (pickupPayments.length > 0 && supports(p.delivery, "pickup")) || (shipping && supports(p.delivery, "shipping"));
    return { ...p, stock: availableDelivery ? stock : { canBuy: false, label: "Delivery unavailable" }, priceCents: p.priceCents - discount, regularCents: discount > 0 ? p.priceCents : null };
  });
  const luxe = s.slug === "intensity-salon";
  return (
    <main className={`mx-auto max-w-6xl space-y-6 px-4 py-6 pb-28 sm:px-6${luxe ? " intensity-luxe-store rounded-2xl bg-background text-foreground" : ""}`} style={luxe ? { "--background": "#191717", "--surface": "#292525", "--foreground": "#f8efe3", "--muted": "#d8c6ba", "--line": "#776043", "--accent": "#e8b2b5", "--on-accent": "#191717", colorScheme: "dark" } as React.CSSProperties : accentStyle(s.branding)}>
      <nav aria-label="Salon" className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <Link href={`/s/${s.slug}`} className="inline-flex min-h-11 items-center font-semibold underline">← {s.name}</Link>
        {s.bookingOpen && <Link href={`/s/${s.slug}/book`} className="staff-control">Book an appointment</Link>}
      </nav>
      <ShopView
        slug={s.slug}
        logoUrl={s.logoUrl}
        coverUrl={s.coverUrl}
        salon={s.name}
        timezone={s.timezone}
        checkout={checkout}
        pickupPayments={pickupPayments}
        shipping={shipping}
        ordered={typeof sp.ordered === "string" ? sp.ordered : null}
        merchandising={merchandising}
        offer={active && catalog.some((p) => p.stock.canBuy && p.regularCents !== null) ? active : null}
        source={typeof sp.from === "string" ? sp.from.replace(/[^a-z0-9:-]/gi, "").slice(0, 80) : null}
        products={catalog}
      />
      <DirectShop slug={s.slug} salon={s.name} products={direct} shipCents={hv.storeShipCents} freeOverCents={hv.storeFreeOverCents} done={directDone && directDone.state !== "none" ? directDone : null} />
      {bookingOffer && <PublicOffer slug={s.slug} offer={bookingOffer} />}
      {s.shopLinks.length > 0 && (
        <p className="text-sm">Also from {s.name}: {s.shopLinks.map((l, i) => <span key={l.key}>{i > 0 && " · "}<a href={`/s/${s.slug}/go/${l.key}`} rel="noopener" className="underline">{l.label} ↗</a></span>)}</p>
      )}
    </main>
  );
}
