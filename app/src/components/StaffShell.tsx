import Link from "next/link";
import { redirect } from "next/navigation";
import { navFor } from "@/lib/auth/permissions";
import { getContext } from "@/lib/context";
import { featureForPath, featureInfo, type Feature } from "@/lib/features/catalog";
import { isPlatformAdmin } from "@/lib/platform/salons";
import { membershipsOf } from "@/lib/setup/bootstrap";
import { endSupport } from "@/app/hq/access/actions";
import AnnouncementBanner from "./AnnouncementBanner";
import { StaffFrame } from "./StaffNavigation";

/**
 * Render the same navigation and account controls for each signed-in staff route.
 * Pages in a feature the salon turned off: the team goes back to Today; the
 * owner can still open them to finish what's under way, with a note saying so.
 */
export async function StaffShell({ current, feature, canSwitch, accountInContent, children }: {
  current: string;
  /** The feature this page belongs to, when it isn't the menu item's (e.g. online orders under Sell). */
  feature?: Feature;
  canSwitch?: boolean;
  accountInContent?: boolean;
  children: React.ReactNode;
}) {
  const ctx = await getContext();
  const off = feature ?? featureForPath(current);
  const turnedOff = off && !ctx.has(off) ? off : null;
  if (turnedOff && ctx.staff.role !== "owner") redirect(`/app/today?off=${turnedOff}`);

  const several = canSwitch ?? (await membershipsOf(ctx.user.id)).length > 1;
  const links = navFor(ctx.perms).filter((link) => {
    const f = featureForPath(link.href);
    return !f || ctx.has(f);
  });
  if (ctx.staff.role === "owner") {
    const at = links.findIndex((l) => l.href === "/app/settings/salon");
    links.splice(at < 0 ? links.length : at + 1, 0, { href: "/app/settings/features", label: "Features" });
  }
  if (isPlatformAdmin(ctx.user.email)) links.push({ href: "/app/admin", label: "Platform" });
  if (ctx.business.kind === "solo" || ctx.staff.role !== "owner") links.push({ href: "/app/join-salon", label: "Join a salon" });
  links.push({ href: "/app/help", label: "Help" });

  // Notices from Chairvana HQ this person hasn't dismissed.
  const [{ data: notes }, { data: dismissed }] = await Promise.all([
    ctx.supabase.from("announcements").select("id,title,body,level").order("starts_at", { ascending: false }).limit(5),
    ctx.supabase.from("announcement_dismissals").select("announcement_id").eq("user_id", ctx.user.id),
  ]);
  const hidden = new Set((dismissed ?? []).map((d) => d.announcement_id as string));
  const showing = (notes ?? []).filter((n) => !hidden.has(n.id as string)).slice(0, 2);

  return (
    <StaffFrame role={ctx.staff.role} links={links} current={current} salon={ctx.business.name} name={ctx.staff.display_name} canSwitch={several} accountInContent={accountInContent}>
      {ctx.staff.supportUntil && (
        <div role="status" className="sticky top-0 z-40 flex flex-wrap items-center justify-center gap-3 bg-amber-500 px-4 py-2 text-sm font-semibold text-black">
          <span>Chairvana support access to {ctx.business.name} · ends {new Date(ctx.staff.supportUntil).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: ctx.business.timezone })}. Everything you do is logged.</span>
          <form action={endSupport}><button className="rounded-full bg-black px-3 py-1 text-white">End now</button></form>
        </div>
      )}
      {showing.map((n) => <AnnouncementBanner key={n.id} id={n.id} title={n.title} body={n.body} level={n.level} />)}
      {turnedOff && (
        <p role="status" className="mx-auto mt-4 max-w-5xl rounded-xl border border-line bg-surface px-4 py-3 text-sm">
          <strong>{featureInfo(turnedOff).label} is turned off.</strong> Your team doesn&apos;t see it. You can still finish anything under way here.{" "}
          <Link href="/app/settings/features" className="font-semibold underline">Features</Link>
        </p>
      )}
      {children}
    </StaffFrame>
  );
}
