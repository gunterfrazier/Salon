import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { whoAmI } from "@/lib/auth/whoami";
import { loadSalonProfile } from "@/lib/data/salon-profile";
import { featuredBookingOffer } from "@/lib/promo/server";
import { todayIn } from "@/lib/time/zone";
import { loadPublicReviews } from "@/lib/reviews/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { cleanWalkinSettings } from "@/lib/walkins/engine";
import { lineBusinessBySlug, loadLine } from "@/lib/walkins/server";
import { SalonView } from "./SalonView";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ stylist?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const s = await loadSalonProfile((await params).slug);
  if (!s) return { title: "Salon not found", openGraph: null };
  const place = [s.city, s.state].filter(Boolean).join(", ");
  const description = s.about || `Book online with ${s.name}${place ? ` in ${place}` : ""}.`;
  return {
    title: s.name,
    description,
    openGraph: {
      type: "website",
      title: s.name,
      description,
      url: `/s/${s.slug}`,
      siteName: "Chairvana",
      images: s.coverUrl
        ? [{ url: s.coverUrl, alt: s.name }]
        : [{ url: "/brand/og.png?v=3", width: 1200, height: 630, alt: "Chairvana" }],
    },
  };
}

/** A salon's public page: about, address, hours, stylists, services and booking. */
export default async function SalonPage({ params, searchParams }: Props) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const s = await loadSalonProfile(slug);
  if (!s) notFound();
  // Signed-in customer: show "my salon / my stylist" buttons.
  const who = await whoAmI().catch(() => null);
  let pref: { business: string | null; staff: string | null } | null = null;
  if (who?.kind === "customer") {
    const { data } = await createAdminClient().from("customers").select("preferred_business_id,preferred_staff_id").eq("id", who.customerId).single();
    pref = { business: data?.preferred_business_id ?? null, staff: data?.preferred_staff_id ?? null };
  }
  const lb = await lineBusinessBySlug(createAdminClient(), s.slug);
  const walk = lb ? cleanWalkinSettings(lb.walkin_settings) : null;
  const line = lb && walk && walk.mode !== "off" ? await loadLine(createAdminClient(), lb).catch(() => null) : null;
  const [reviews, offer] = await Promise.all([
    loadPublicReviews(createAdminClient(), s.id).catch(() => null),
    s.bookingOpen && s.marketingEnabled && walk?.mode !== "only" && s.stylists.length
      ? featuredBookingOffer(createAdminClient(), s.id, todayIn(s.timezone), { showcase: true })
      : null,
  ]);
  return <SalonView s={s} offer={offer} stylistId={sp.stylist} pref={pref} hasLine={!!lb} walk={walk} line={line} reviews={reviews} />;
}
