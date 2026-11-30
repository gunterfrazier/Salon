import Link from "next/link";
import { BrandMark, Wordmark } from "./Brand";
import { Icon } from "./TabBar";

const primary = [
  ["/app/today", "today"],
  ["/app/calendar", "calendar"],
  ["/app/clients", "clients"],
  ["/app/settings/services", "services"],
  ["/app/inventory", "inventory"],
  ["/app/settings/salon", "settings"],
] as const;

type NavLink = { href: string; label: string };

export function TodayRail({ links }: { links: NavLink[] }) {
  const other = links.filter(({ href }) => !primary.some(([path]) => path === href));
  return (
    <aside className="hidden bg-[#2c182d] text-[#f5f0e7] md:block">
      <div className="sticky top-0 max-h-dvh overflow-y-auto px-3 py-7 lg:px-4">
        <Link href="/app" aria-label="Chairvana home" className="mb-7 flex min-h-16 flex-col items-center justify-center gap-1">
          <BrandMark className="h-8 w-auto text-water" />
          <Wordmark className="text-xl" />
        </Link>
        <nav aria-label="Staff navigation" className="space-y-1">
          {primary.map(([href, icon]) => {
            const link = links.find((item) => item.href === href);
            if (!link) return null;
            const active = href === "/app/today";
            return (
              <Link key={href} href={href} aria-current={active ? "page" : undefined}
                className={`flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-water ${active ? "bg-white/20 font-semibold" : "hover:bg-white/10"}`}>
                <Icon name={icon} className={`size-5 shrink-0 ${active ? "text-water" : ""}`} />
                {href === "/app/settings/salon" ? "Settings" : href === "/app/calendar" ? "Appointments" : link.label}
              </Link>
            );
          })}
          {other.length > 0 && (
            <details className="pt-2 text-sm">
              <summary className="cursor-pointer rounded-xl px-3 py-3 font-medium hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-water">More</summary>
              {other.map(({ href, label }) => <Link key={href} href={href} className="block rounded-xl px-3 py-3 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-water">{label}</Link>)}
            </details>
          )}
        </nav>
      </div>
    </aside>
  );
}

export function TodayAccount({ salon, name, canSwitch }: { salon: string; name: string; canSwitch: boolean }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join("").toUpperCase();
  return (
    <div className="hidden min-w-0 flex-wrap items-center gap-2 md:flex">
      {canSwitch ? <Link href="/app/switch" aria-label={`Switch salon, current salon ${salon}`} className="rounded-xl border border-line bg-surface px-3 py-3 text-sm font-semibold break-words hover:border-muted">{salon} <span aria-hidden="true">⌄</span></Link>
        : <span className="rounded-xl border border-line bg-surface px-3 py-3 text-sm font-semibold break-words">{salon}</span>}
      <Link href="/app/account" aria-label="Account" className="grid size-11 shrink-0 place-items-center rounded-full border border-line bg-surface text-sm font-semibold hover:border-muted">{initials || "A"}</Link>
    </div>
  );
}
