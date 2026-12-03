import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { accentStyle } from "@/lib/branding";
import { loadSalonProfile } from "@/lib/data/salon-profile";
import { cleanMerchandising } from "@/lib/store/merchandising";
import { featuredBookingOffer } from "@/lib/promo/server";
import { todayIn } from "@/lib/time/zone";
import PublicOffer from "../PublicOffer";
import { stockLabel } from "@/lib/store/rules";
import { shopProducts } from "@/lib/store/server";
import { createAdminClient } from "@/lib/supabase/admin";
import ShopView from "./ShopView";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ from?: string }> };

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
  const [products, bookingOffer] = await Promise.all([
    shopProducts(db, s.id, s.slug === "intensity-salon"),
    s.bookingOpen && s.marketingEnabled && s.stylists.length
      ? featuredBookingOffer(db, s.id, todayIn(s.timezone), { showcase: true })
      : null,
  ]);
  const merchandising = s.merchandising ?? cleanMerchandising(null);
  const today = todayIn(s.timezone);
  const offer = merchandising.retailOffer;
  const active = offer && offer.startsOn <= today && offer.endsOn >= today ? offer : null;
  const catalog = products.map((p) => {
    const stock = stockLabel(p.available);
    const discount = active && p.group === active.group ? Math.round(p.priceCents * active.percent / 100) : 0;
    return { ...p, stock, priceCents: p.priceCents - discount, regularCents: discount > 0 ? p.priceCents : null };
  });
  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 pb-28 sm:px-6" style={accentStyle(s.branding)}>
      <nav aria-label="Salon" className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <Link href={`/s/${s.slug}`} className="inline-flex min-h-11 items-center font-semibold underline">← {s.name}</Link>
        {s.bookingOpen && <Link href={`/s/${s.slug}/book`} className="staff-control">Book an appointment</Link>}
      </nav>
      <ShopView
        slug={s.slug}
        salon={s.name}
        timezone={s.timezone}
        merchandising={merchandising}
        offer={active && catalog.some((p) => p.stock.canBuy && p.regularCents !== null) ? active : null}
        source={typeof sp.from === "string" ? sp.from.replace(/[^a-z0-9:-]/gi, "").slice(0, 80) : null}
        products={catalog}
      />
      {bookingOffer && <PublicOffer slug={s.slug} offer={bookingOffer} />}
      {s.shopLinks.length > 0 && (
        <p className="text-sm">Also from {s.name}: {s.shopLinks.map((l, i) => <span key={l.key}>{i > 0 && " · "}<a href={`/s/${s.slug}/go/${l.key}`} rel="noopener" className="underline">{l.label} ↗</a></span>)}</p>
      )}
    </main>
  );
}
