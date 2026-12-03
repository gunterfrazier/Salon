import { NextRequest, NextResponse } from "next/server";
import { loadPublicBusiness } from "@/lib/data/public-booking";
import { campaignChannel, campaignKey } from "@/lib/promo/campaign";
import { normalizeCode } from "@/lib/promo/promo";
import { featuredBookingOffer } from "@/lib/promo/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIn } from "@/lib/time/zone";

export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string; code: string }> }) {
  const { slug, code: raw } = await params;
  const b = await loadPublicBusiness({ slug });
  if (!b) return NextResponse.redirect(new URL(`/s/${encodeURIComponent(slug)}`, req.url));
  const target = new URL(`/s/${b.slug}/book`, req.url);
  const channel = campaignChannel(req.nextUrl.searchParams.get("channel"));
  const code = normalizeCode(raw);
  if (channel && code && b.marketingEnabled) {
    const db = createAdminClient();
    const offer = await featuredBookingOffer(db, b.id, todayIn(b.timezone), { code });
    if (offer) {
      await db.from("link_clicks").insert({ business_id: b.id, link_key: campaignKey(offer.code, channel) });
      target.searchParams.set("offer", offer.code);
      target.searchParams.set("channel", channel);
    }
  }
  return NextResponse.redirect(target, { headers: { "Cache-Control": "no-store" } });
}
