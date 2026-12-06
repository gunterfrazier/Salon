import "server-only";
import { branding, type Branding } from "../branding";
import { mediaUrl } from "../media";
import type { Hours } from "../context";
import { createAdminClient } from "../supabase/admin";
import { readCheckoutSettings, type CheckoutSettings } from "../store/checkout";
import { cleanMerchandising, type Merchandising } from "../store/merchandising";
import { cleanLinks } from "../store/links";
import { STAFF_COLS, onlineBookable, toStylists, type StaffRow } from "../staff/stylists";
import { loadPublicServices, type PublicService } from "./public-booking";
import { resolveFeatures } from "../features/catalog";

export interface SalonProfile {
  id: string;
  slug: string;
  name: string;
  timezone: string;
  hours: Hours;
  street: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  phone: string | null;
  about: string | null;
  social: Record<string, string>;
  branding: Branding;
  logoUrl: string | null;
  coverUrl: string | null;
  photos: { id: string; url: string; caption: string | null; staffId: string | null }[];
  lat: number | null;
  lng: number | null;
  stylists: { id: string; name: string; title: string | null; bio: string | null; serviceIds: string[] | null; specialties: string[]; profilePublic: boolean; hours: Hours | null }[];
  /** Published portfolio stories, newest first. */
  stories: { slug: string; title: string; subtitle: string | null; staffId: string | null; afterUrl: string }[];
  /** The online store is on and has something to sell. */
  shopOpen: boolean;
  merchandising?: Merchandising;
  checkout?: CheckoutSettings;
  /** Clients can book online (the salon has online booking on). */
  bookingOpen: boolean;
  marketingEnabled?: boolean;
  /** The walk-in line can be joined online. */
  lineOpen: boolean;
  /** The salon's other shops (its own merch sites), opened through a click-counting link. */
  shopLinks: { key: string; label: string }[];
  services: PublicService[];
}

/** An approved salon's public page. */
export async function loadSalonProfile(slug: string): Promise<SalonProfile | null> {
  const db = createAdminClient();
  const { data: b } = await db
    .from("businesses")
    .select("id,slug,name,timezone,business_hours,street,city,state,zip,phone,about,lat,lng,social,branding,store_settings,features,group_id")
    .eq("slug", slug.toLowerCase())
    .eq("status", "approved")
    .maybeSingle();
  if (!b) return null;
  const { data: group } = b.group_id ? await db.from("salon_groups").select("feature_defaults").eq("id", b.group_id).maybeSingle() : { data: null };
  const features = resolveFeatures(group?.feature_defaults ?? null, b.features);
  const [{ data: staff }, services, { data: photoRows }, { data: storyRows }, { count: listed }, { count: hvListed }] = await Promise.all([
    db.from("staff").select(`${STAFF_COLS},bio,specialties,profile_public`).eq("business_id", b.id),
    loadPublicServices(b.id),
    db.from("salon_photos").select("id,path,caption,staff_id").eq("business_id", b.id).order("sort").order("created_at", { ascending: false }).limit(48),
    db.from("portfolio_stories").select("slug,title,subtitle,staff_id,after_path").eq("business_id", b.id).not("published_at", "is", null).order("published_at", { ascending: false }).limit(24),
    db.from("products").select("id", { count: "exact", head: true }).eq("business_id", b.id).eq("storefront_listed", true).eq("archived", false).not("price_cents", "is", null).or("catalog_type.is.null,catalog_type.neq.professional"),
    db.from("hv_store_listings").select("id", { count: "exact", head: true }).eq("business_id", b.id).eq("active", true),
  ]);
  const look = branding(b.branding);
  const rows = (staff ?? []) as unknown as (StaffRow & { bio: string | null; specialties: string[] | null; profile_public: boolean | null })[];
  const stylists = onlineBookable(toStylists(rows)).map((s) => {
    const r = rows.find((x) => x.id === s.id);
    return { id: s.id, name: s.name, title: s.title, bio: r?.bio ?? null, serviceIds: s.serviceIds, specialties: r?.specialties ?? [], profilePublic: r?.profile_public !== false, hours: s.hours };
  });
  return {
    id: b.id, slug: b.slug, name: b.name, timezone: b.timezone, hours: b.business_hours as Hours,
    street: b.street, city: b.city, state: b.state, zip: b.zip, phone: b.phone, about: b.about, social: (b.social ?? {}) as Record<string, string>, branding: look, logoUrl: mediaUrl(look.logoPath), coverUrl: mediaUrl(look.coverPath), photos: (photoRows ?? []).map((p) => ({ id: p.id, url: mediaUrl(p.path)!, caption: p.caption, staffId: p.staff_id })), lat: b.lat, lng: b.lng,
    stylists, services,
    stories: (storyRows ?? []).map((r) => ({ slug: r.slug as string, title: r.title as string, subtitle: r.subtitle as string | null, staffId: r.staff_id as string | null, afterUrl: mediaUrl(r.after_path as string)! })),
    shopOpen: features.has("storefront") && ((listed ?? 0) > 0 || (hvListed ?? 0) > 0),
    checkout: readCheckoutSettings((b.store_settings as { checkout?: unknown } | null)?.checkout),
    merchandising: cleanMerchandising((b.store_settings as { merchandising?: unknown } | null)?.merchandising),
    bookingOpen: features.has("online_booking"),
    marketingEnabled: features.has("marketing"),
    lineOpen: features.has("walkins"),
    shopLinks: cleanLinks((b.store_settings as { links?: unknown } | null)?.links).map(({ key, label }) => ({ key, label })),
  };
}
