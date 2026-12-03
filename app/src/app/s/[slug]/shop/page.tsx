import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { accentStyle } from "@/lib/branding";
import { loadSalonProfile } from "@/lib/data/salon-profile";
import { cleanMerchandising } from "@/lib/store/merchandising";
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
  const products = await shopProducts(createAdminClient(), s.id, s.slug === "intensity-salon");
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
        merchandising={s.merchandising ?? cleanMerchandising(null)}
        source={sp.from ? sp.from.replace(/[^a-z0-9:-]/gi, "").slice(0, 80) : null}
        products={products.map((p) => ({ ...p, stock: stockLabel(p.available) }))}
      />
      {s.shopLinks.length > 0 && (
        <p className="text-sm">Also from {s.name}: {s.shopLinks.map((l, i) => <span key={l.key}>{i > 0 && " · "}<a href={`/s/${s.slug}/go/${l.key}`} rel="noopener" className="underline">{l.label} ↗</a></span>)}</p>
      )}
    </main>
  );
}
