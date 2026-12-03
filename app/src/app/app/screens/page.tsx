import { StaffShell } from "@/components/StaffShell";
import { requirePermission } from "@/lib/context";
import { mediaUrl } from "@/lib/media";
import { cleanControl } from "@/lib/screens/playback";
import { cleanPlaylist, cleanSettings } from "@/lib/screens/slides";
import { ensureStations, takesClients, type StationOwner } from "@/lib/screens/stations";
import { STYLIST_COLORS } from "@/lib/staff/stylists";
import ScreensView from "./ScreensView";

export const metadata = { title: "Screens" };
export const dynamic = "force-dynamic";

export default async function ScreensPage() {
  const ctx = await requirePermission("settings.salon");
  // Every stylist gets their own station (new team members too).
  await ensureStations(ctx.supabase, ctx.business.id);
  const [{ data: staff }, { data: screens }, { data: media }, { data: devices }] = await Promise.all([
    ctx.supabase.from("staff").select("id,display_name,color,sort,active,bookable,suspended_at").eq("business_id", ctx.business.id).order("sort"),
    ctx.supabase.from("screens").select("id,name,audience,token,playlist,settings,control,staff_id,enabled").eq("business_id", ctx.business.id).order("sort").order("created_at"),
    ctx.supabase.from("signage_media").select("id,path,title,source,kind,created_at").eq("business_id", ctx.business.id).order("created_at", { ascending: false }).limit(200),
    ctx.supabase.from("screen_devices").select("screen_id,last_seen").eq("business_id", ctx.business.id),
  ]);
  const checkedAt = new Date().getTime();
  const timeFormat = new Intl.DateTimeFormat("en-US", { timeZone: ctx.business.timezone, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const tvs = (id: string) => {
    const mine = (devices ?? []).filter((d) => d.screen_id === id);
    const lastTime = Math.max(0, ...mine.flatMap((d) => d.last_seen ? [Date.parse(d.last_seen)] : []));
    return {
      total: mine.length,
      on: mine.filter((d) => d.last_seen && checkedAt - Date.parse(d.last_seen) < 5 * 60_000).length,
      lastSeen: lastTime > 0 ? timeFormat.format(lastTime) : null,
    };
  };
  const owners = new Map(((staff ?? []) as (StationOwner & { color: string | null })[]).map((m, i) => [m.id, { name: m.display_name, color: m.color ?? STYLIST_COLORS[i % STYLIST_COLORS.length], current: takesClients(m) }]));
  const site = process.env.SITE_URL ?? "https://chairvana.app";
  return (
    <StaffShell current="/app/screens">
      <ScreensView
        screens={(screens ?? []).map((s) => {
          const audience = s.audience === "staff" ? ("staff" as const) : ("public" as const);
          const playback = cleanControl(s.control);
          const settings = cleanSettings(s.settings);
          const playlist = cleanPlaylist(s.playlist, audience);
          return {
            id: s.id, name: s.name, audience, link: audience === "public" ? `${site}/tv/${s.token}` : null,
            slides: playlist.length, touch: settings.touch, orientation: settings.rotate ? "Portrait" : "Landscape", tvs: tvs(s.id),
            enabled: s.enabled !== false,
            owner: s.staff_id ? owners.get(s.staff_id) ?? null : null,
            playback: playback.pausedAt !== null ? "Paused" : playback.override && playback.override.until > checkedAt ? "Temporary playlist" : undefined,
          };
        })}
        media={(media ?? []).map((m) => ({ id: m.id, url: mediaUrl(m.path)!, title: m.title, source: m.source as "upload" | "studio" | "brand", kind: (m.kind === "video" ? "video" : "image") as "image" | "video" }))}
      />
    </StaffShell>
  );
}
