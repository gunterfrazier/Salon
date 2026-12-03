import { notFound } from "next/navigation";
import { StaffShell } from "@/components/StaffShell";
import { requirePermission } from "@/lib/context";
import { mediaUrl } from "@/lib/media";
import { cleanPlaylist, cleanSettings } from "@/lib/screens/slides";
import { STAFF_COLS, toStylists, type StaffRow } from "@/lib/staff/stylists";
import ScreenEditor from "./ScreenEditor";
import { branding } from "@/lib/branding";
import { themeFontVars } from "@/lib/screens/fonts";

export const metadata = { title: "Edit screen" };
export const dynamic = "force-dynamic";

export default async function EditScreenPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const ctx = await requirePermission("settings.salon");
  const [{ data: s }, { data: media }, { data: staff }, { data: devices }, { data: others }, { data: biz }] = await Promise.all([
    ctx.supabase.from("screens").select("id,name,audience,token,playlist,settings,staff_id").eq("id", id).eq("business_id", ctx.business.id).maybeSingle(),
    ctx.supabase.from("signage_media").select("id,path,title,kind").eq("business_id", ctx.business.id).order("created_at", { ascending: false }).limit(200),
    ctx.supabase.from("staff").select(STAFF_COLS).eq("business_id", ctx.business.id),
    ctx.supabase.from("screen_devices").select("id,name,paired_at,last_seen,health,user_agent").eq("screen_id", id).eq("business_id", ctx.business.id).order("paired_at"),
    ctx.supabase.from("screens").select("id,name").eq("business_id", ctx.business.id).neq("id", id).order("name"),
    ctx.supabase.from("businesses").select("branding").eq("id", ctx.business.id).single(),
  ]);
  if (!s) notFound();
  const audience = s.audience === "staff" ? ("staff" as const) : ("public" as const);
  const site = process.env.SITE_URL ?? "https://chairvana.app";
  return (
    <StaffShell current="/app/screens">
      <ScreenEditor
        screen={{ id: s.id, name: s.name, audience, playlist: cleanPlaylist(s.playlist, "staff"), settings: cleanSettings(s.settings), link: audience === "public" ? `${site}/tv/${s.token}` : null, owner: s.staff_id ? ((staff ?? []) as StaffRow[]).find((m) => m.id === s.staff_id)?.display_name ?? "A team member" : null }}
        media={(media ?? []).map((m) => ({ id: m.id, url: mediaUrl(m.path)!, title: m.title, kind: (m.kind === "video" ? "video" : "image") as "image" | "video" }))}
        stylists={toStylists((staff ?? []) as StaffRow[]).map((x) => ({ id: x.id, name: x.name }))}
        devices={(devices ?? []).map((d) => ({ id: d.id, name: d.name, pairedAt: d.paired_at, lastSeen: d.last_seen, slide: (d.health as { slide?: string | null } | null)?.slide ?? null, saved: (d.health as { saved?: number | null } | null)?.saved ?? null, total: (d.health as { total?: number | null } | null)?.total ?? null, failedMedia: (d.health as { failedMedia?: number | null } | null)?.failedMedia ?? null }))}
        otherScreens={others ?? []}
        brandAccent={branding(biz?.branding).accent ?? null}
        fonts={themeFontVars}
      />
    </StaffShell>
  );
}
