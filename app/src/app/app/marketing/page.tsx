import { createAdminClient } from "@/lib/supabase/admin";
import { CAMPAIGN_CHANNELS, campaignKey } from "@/lib/promo/campaign";
import { addDays, todayIn, zonedToUtc } from "@/lib/time/zone";
import { all } from "@/lib/data/reports";
import { StaffShell } from "@/components/StaffShell";
import { requirePermission } from "@/lib/context";
import { mergeNotificationSettings } from "@/lib/notify/settings";
import MarketingView from "./MarketingView";
import { PROMO_COLS, toPromo } from "@/lib/promo/server";
import { loyaltySettings } from "@/lib/promo/loyalty";

export const metadata = { title: "Marketing" };
export const dynamic = "force-dynamic";

export default async function MarketingPage() {
  const ctx = await requirePermission("settings.salon");
  const { data: b } = await ctx.supabase.from("businesses").select("slug,social,notification_settings,loyalty").eq("id", ctx.business.id).single();
  const site = process.env.SITE_URL ?? "https://chairvana.app";
  const [{ data: promos }, { data: uses }, { data: services }] = await Promise.all([
    ctx.supabase.from("promo_codes").select(PROMO_COLS).eq("business_id", ctx.business.id).order("created_at", { ascending: false }),
    ctx.supabase.from("promo_redemptions").select("promo_id,discount_cents,campaign_channel,appointments(status)").eq("business_id", ctx.business.id),
    ctx.supabase.from("services").select("id,name").eq("business_id", ctx.business.id).eq("archived", false).order("name"),
  ]);
  const live = (uses ?? []).filter((u) => (u.appointments as unknown as { status: string } | null)?.status !== "cancelled");
  const db = createAdminClient();
  const start = zonedToUtc(addDays(todayIn(ctx.business.timezone), -29), 0, ctx.business.timezone).toISOString();
  const [clicks, pickups] = await Promise.all([
    all<{ link_key: string }>(() => db.from("link_clicks").select("link_key").eq("business_id", ctx.business.id)
      .like("link_key", "offer:%").gte("clicked_at", start).order("id")),
    all<{ source: string; total_cents: number }>(() => db.from("shop_orders").select("source,total_cents").eq("business_id", ctx.business.id)
      .eq("status", "picked_up").like("source", "offer:%").order("id")),
  ]);
  const campaignMetrics = Object.fromEntries((promos ?? []).filter((row) => row.public_booking).map((row) => [
    row.id,
    CAMPAIGN_CHANNELS.map(([channel]) => {
      const key = campaignKey(row.code, channel);
      const completed = live.filter((use) => use.promo_id === row.id && use.campaign_channel === channel
        && (use.appointments as unknown as { status: string } | null)?.status === "completed");
      const orders = pickups.filter((order) => order.source === key);
      return {
        channel, clicks: clicks.filter((click) => click.link_key === key).length,
        completed: completed.length, discount: completed.reduce((sum, use) => sum + use.discount_cents, 0),
        paidPickups: orders.length, pickupCents: orders.reduce((sum, order) => sum + order.total_cents, 0),
      };
    }),
  ]));
  return (
    <StaffShell current="/app/marketing">
      <MarketingView
        salon={ctx.business.name}
        campaignMetrics={campaignMetrics}
        showScreens={ctx.has("screens")}
        pageUrl={`${site}/s/${b?.slug}`}
        shortUrl={`${site}/${b?.slug}`}
        bookUrl={`${site}/s/${b?.slug}/book`}
        googleReview={mergeNotificationSettings(b?.notification_settings).client.reviewRequest.url || null}
        social={(b?.social ?? {}) as Record<string, string>}
        promos={(promos ?? []).map((r) => ({ ...toPromo(r as Parameters<typeof toPromo>[0]), uses: live.filter((u) => u.promo_id === r.id).length, saved: live.filter((u) => u.promo_id === r.id).reduce((n, u) => n + u.discount_cents, 0) }))}
        services={services ?? []}
        loyalty={loyaltySettings(b?.loyalty)}
      />
    </StaffShell>
  );
}
