import type { Ctx } from "@/lib/context";
import { branding } from "@/lib/branding";
import { mediaUrl } from "@/lib/media";

/** What the salon profile and branding forms need (Settings → Salon and setup). */
export async function loadSalonForms(ctx: Ctx) {
  const [{ data: b }, { data: photos }, { data: staff }] = await Promise.all([
    ctx.supabase.from("businesses").select("name,slug,street,city,state,zip,phone,about,listed,status,lat,lng,branding").eq("id", ctx.business.id).single(),
    ctx.supabase.from("salon_photos").select("id,path,caption,staff(display_name)").eq("business_id", ctx.business.id).order("sort").order("created_at", { ascending: false }).limit(60),
    ctx.supabase.from("staff").select("id,display_name").eq("business_id", ctx.business.id).eq("active", true).eq("bookable", true).order("sort"),
  ]);
  const look = branding(b?.branding);
  return {
    b,
    profile: {
      initial: { name: b?.name ?? "", slug: b?.slug ?? "", street: b?.street ?? "", city: b?.city ?? "", state: b?.state ?? "", zip: b?.zip ?? "", phone: b?.phone ?? "", about: b?.about ?? "", listed: b?.listed ?? true },
      status: (b?.status as string | undefined) ?? "approved",
      located: b?.lat != null,
    },
    brand: {
      name: b?.name ?? ctx.business.name,
      accent: look.accent,
      logoUrl: mediaUrl(look.logoPath),
      coverUrl: mediaUrl(look.coverPath),
      logoStyle: look.logoStyle,
      logoTint: look.logoTint,
      coverFocus: look.coverFocus,
      photos: (photos ?? []).map((p) => ({ id: p.id, url: mediaUrl(p.path)!, caption: p.caption, staff: (p.staff as unknown as { display_name: string } | null)?.display_name ?? null })),
      stylists: (staff ?? []).map((x) => ({ id: x.id, name: x.display_name })),
    },
  };
}
