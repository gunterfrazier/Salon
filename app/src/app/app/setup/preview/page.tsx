import { redirect } from "next/navigation";
import { getContext } from "@/lib/context";
import { accentStyle, branding } from "@/lib/branding";
import { loadPublicServices } from "@/lib/data/public-booking";
import { mediaUrl } from "@/lib/media";
import { policyText } from "@/lib/policy/text";
import { rolloutFor } from "@/lib/rollout";
import { sampleAvailability } from "@/lib/setup/sample";
import { onlineBookable, STAFF_COLS, toStylists, type StaffRow } from "@/lib/staff/stylists";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIn } from "@/lib/time/zone";
import PreviewBooking from "./PreviewBooking";

export const metadata = { title: "Booking preview" };
export const dynamic = "force-dynamic";

const HEX = /^#[0-9a-f]{6}$/i;
const pct = (v: string | undefined, d: number) => (v && /^\d{1,3}$/.test(v) ? Math.min(100, Number(v)) : d);

/**
 * The client's booking screen for the owner's phone preview (setup and branding):
 * the salon's real menu and look, with unsaved changes from the address
 * (?accent=&fx=&fy=), and sample openings. Nothing is booked or sent.
 */
export default async function BookingPreviewPage({ searchParams }: { searchParams: Promise<{ accent?: string; fx?: string; fy?: string }> }) {
  const ctx = await getContext();
  if (!ctx.can("settings.salon")) redirect("/app/today?denied=1");
  const sp = await searchParams;
  const db = createAdminClient();
  const [{ data: b }, services, { data: staff }, photo] = await Promise.all([
    db.from("businesses").select("slug,name,timezone,business_hours,policy_settings,pricing_rules,branding").eq("id", ctx.business.id).single(),
    loadPublicServices(ctx.business.id),
    db.from("staff").select(STAFF_COLS).eq("business_id", ctx.business.id),
    rolloutFor("guest_booking_layout", ctx.business.id, db),
  ]);
  const saved = branding(b?.branding);
  const look = { ...saved, accent: sp.accent && HEX.test(sp.accent) ? sp.accent.toLowerCase() : saved.accent, coverFocus: { x: pct(sp.fx, saved.coverFocus.x), y: pct(sp.fy, saved.coverFocus.y) } };
  const tz = ctx.business.timezone;
  const { dates, times } = sampleAvailability(todayIn(tz), ctx.business.business_hours);
  const stylists = onlineBookable(toStylists((staff ?? []) as unknown as StaffRow[]));
  return (
    <div className="public-salon" style={accentStyle(look)} data-booking-accent={look.accent ? "" : undefined}>
      <PreviewBooking
        layout={photo ? "photo" : "classic"}
        coverUrl={mediaUrl(look.coverPath)}
        coverFocus={look.coverFocus}
        salon={(b?.slug as string) ?? "preview"}
        business={{ name: (b?.name as string) ?? ctx.business.name, timezone: tz, hours: ctx.business.business_hours, policy: ctx.business.policy_settings, rules: ctx.business.pricing_rules?.bundles ?? [] }}
        services={services}
        dates={dates}
        times={times}
        policyLines={policyText(ctx.business.policy_settings)}
        stylists={stylists.map((s) => ({ id: s.id, name: s.name, title: s.title, serviceIds: s.serviceIds, own: s.own }))}
      />
    </div>
  );
}
