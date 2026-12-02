import type { Metadata } from "next";
import { EMPTY_BRANDING } from "@/lib/branding";
import type { SalonProfile } from "@/lib/data/salon-profile";
import type { PublicService } from "@/lib/data/public-booking";
import type { WalkinSettings } from "@/lib/walkins/engine";
import SalonCredit from "@/app/s/[slug]/SalonCredit";
import { SalonView, type SalonViewProps } from "@/app/s/[slug]/SalonView";
import { sampleSalon } from "../sample";

export const metadata: Metadata = { title: "Sample salon page", robots: { index: false } };

const svc = (id: string, category: string, name: string, cents: number, min: number, more: Partial<PublicService> = {}): PublicService => ({
  id, key: id, name, description: null, price_type: "fixed", price_cents: cents, estimated_hours: null, active_min: min, processing_min: 0, finish_min: 0,
  deposit_category: "standard", stage: "cut", includes: [], is_add_on: false, category, sort: 0, categorySort: 0, ...more,
});

const services: PublicService[] = [
  svc("wcut", "Cut & style", "Women's Cut", 3500, 45, { description: "Price may vary by hair type or length." }),
  svc("mcut", "Cut & style", "Men's or Boy's Cut", 2000, 15),
  svc("blow", "Cut & style", "Blowout", 3000, 40),
  svc("gloss", "Color", "Gloss and Tone", 4500, 30, { price_type: "starting_at", processing_min: 20, deposit_category: "color", categorySort: 1 }),
  svc("bal", "Color", "Balayage", 16000, 90, { price_type: "starting_at", processing_min: 45, finish_min: 30, description: "Hand-painted, lived-in color. Includes a toner and style.", deposit_category: "color", categorySort: 1 }),
  svc("consult", "Consultations", "Color Consultation", 0, 15, { price_type: "free", categorySort: 2 }),
];

/** Sample salon pages for checking the design: ?v=logo (own transparent logo), nocover, walkin, off, long. */
export default async function DemoSalonPage({ searchParams }: { searchParams: Promise<{ v?: string; stylist?: string }> }) {
  const { v, stylist } = await searchParams;
  const s: SalonProfile = {
    id: "demo", slug: "demo-salon", name: v === "long" ? "The Extraordinarily Long-Named Hair Studio and Color Bar of Ranburne" : "Intensity Salon",
    timezone: sampleSalon.timezone, hours: { tue: ["15:30", "19:00"], thu: ["15:30", "20:30"], fri: ["09:00", "16:00"], sat: ["07:15", "14:00"] },
    street: "123 Main St", city: "Ranburne", state: "AL", zip: "36273", phone: v === "off" ? null : "(256) 555-0100",
    about: "A modern salon for color, cuts and blowouts.", social: { instagram: "https://instagram.com/" },
    branding: { ...EMPTY_BRANDING, logoStyle: v === "logo" ? "free" : "badge", logoTint: "original", logoTransparent: v === "logo", coverFocus: { x: 50, y: 30 } },
    logoUrl: v === "logo" ? "/brand/logo-ivory.png" : null, coverUrl: v === "nocover" ? null : "/brand/sample-salon.webp",
    photos: [], lat: null, lng: null,
    stylists: [
      { id: "k", name: "Karissa Frazier", title: "Owner and stylist", bio: "Color and cuts.", serviceIds: null, specialties: ["Balayage"], profilePublic: true, hours: null },
      { id: "j", name: "Jordan Reyes", title: "Senior stylist", bio: null, serviceIds: ["wcut", "mcut", "blow"], specialties: [], profilePublic: true, hours: null },
    ],
    stories: [], shopOpen: true, bookingOpen: v !== "off", lineOpen: v === "walkin", shopLinks: [{ key: "merch", label: "Merch" }], services,
  };
  const walk = v === "walkin" ? ({ mode: "only", joinOnline: true } as WalkinSettings) : null;
  const line = v === "walkin" ? ({ anyone: { wait: "about 15 min", staffName: null, start: null }, waiting: [{}, {}] } as unknown as SalonViewProps["line"]) : null;
  const reviews = {
    summary: { count: 85, average: 4.9, histogram: [0, 0, 1, 6, 78] as [number, number, number, number, number] },
    list: [{ id: "r1", rating: 5, body: "Love my color! Exactly what I asked for.", name: "Ava A.", services: "Balayage", staff: "Karissa", at: "2026-11-20T18:00:00Z", reply: null }],
  };
  return (
    <div className="public-salon">
      <SalonView s={s} stylistId={stylist} pref={null} hasLine={v === "walkin"} walk={walk} line={line} reviews={reviews} />
      <SalonCredit />
    </div>
  );
}
