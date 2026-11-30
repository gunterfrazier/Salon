import Link from "next/link";
import { BrandMark, Wordmark } from "./Brand";
import { Icon, TabBar, type Tab } from "./TabBar";

type StaffLink = { href: string; label: string };

const primary = {
  "/app/today": "today",
  "/app/calendar": "calendar",
  "/app/clients": "clients",
  "/app/settings/services": "services",
  "/app/inventory": "inventory",
  "/app/settings/salon": "settings",
} as const;

const mobileIcons: Record<string, Tab["icon"]> = { ...primary, "/app/sell": "sell", "/app/waitlist": "waitlist" };

function groupLinks(links: readonly StaffLink[]) {
  const groups = [
    { label: "Appointments and clients", paths: ["/app/waitlist", "/app/front-desk", "/app/walkins", "/app/clients", "/app/legend"] },
    { label: "Business", paths: ["/app/inventory", "/app/sell", "/app/reports", "/app/marketing", "/app/reviews", "/app/screens"] },
    { label: "Team", paths: ["/app/team", "/app/locations", "/app/shifts", "/app/clock", "/app/pay", "/app/licenses", "/app/out-sick", "/app/join-salon"] },
    { label: "Settings", paths: [] },
  ];
  return groups.map(({ label, paths }) => ({
    label,
    links: links.filter(({ href }) => paths.includes(href) || (label === "Settings" && !groups.some((group) => group.paths.includes(href)))),
  })).filter((group) => group.links.length > 0);
}

export function StaffFrame({ links, current, salon, name, canSwitch, accountInContent = false, children }: {
  links: readonly StaffLink[];
  current: string;
  salon: string;
  name: string;
  canSwitch: boolean;
  accountInContent?: boolean;
  children: React.ReactNode;
}) {
  const primaryLinks = Object.entries(primary).flatMap(([href, icon]) => {
    const link = links.find((candidate) => candidate.href === href);
    return link ? [{ ...link, icon, label: href === "/app/settings/salon" ? "Settings" : href === "/app/calendar" ? "Appointments" : link.label }] : [];
  });
  const tabs = ["/app/today", "/app/calendar", "/app/clients", links.some((link) => link.href === "/app/sell") ? "/app/sell" : "/app/waitlist"]
    .flatMap((href) => {
      const link = links.find((candidate) => candidate.href === href);
      return link ? [{ ...link, icon: mobileIcons[href] }] : [];
    });
  const account = { href: "/app/account", label: "Account" };
  const moreGroups = groupLinks([...links.filter(({ href }) => !tabs.some((tab) => tab.href === href)), account]);
  const extraGroups = groupLinks(links.filter(({ href }) => !(href in primary)));

  return (
    <div className="staff-shell min-h-dvh md:grid md:grid-cols-[10rem_minmax(0,1fr)] lg:grid-cols-[12rem_minmax(0,1fr)]">
      <a href="#staff-content" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2">Skip to content</a>
      <aside className="hidden bg-[#2c182d] text-[#f5f0e7] md:block">
        <div className="sticky top-0 max-h-dvh overflow-y-auto px-3 py-6 lg:px-4">
          <Link href="/app" aria-label="Chairvana home" className="mb-6 flex min-h-16 flex-col items-center justify-center gap-1 rounded-lg focus-visible:outline-2 focus-visible:outline-water">
            <BrandMark className="h-8 w-auto text-water" />
            <Wordmark className="text-xl" />
          </Link>
          <nav aria-label="Staff navigation" className="space-y-1">
            {primaryLinks.map(({ href, icon, label }) => (
              <RailLink key={href} href={href} active={current === href}>
                <Icon name={icon} className={`size-5 shrink-0 ${current === href ? "text-water" : ""}`} />
                {label}
              </RailLink>
            ))}
            {extraGroups.length > 0 && <details open={extraGroups.some(({ links }) => links.some(({ href }) => current === href))}>
              <summary className="cursor-pointer rounded-xl px-3 py-3 text-sm font-semibold hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-water">More</summary>
              {extraGroups.map(({ label, links: group }) => (
                <div key={label} className="mt-2 border-t border-white/15 py-1">
                  <p className="px-3 pt-2 text-xs font-semibold text-white/70">{label}</p>
                  {group.map(({ href, label }) => <RailLink key={href} href={href} active={current === href}>{label}</RailLink>)}
                </div>
              ))}
            </details>}
          </nav>
        </div>
      </aside>
      <div className="min-w-0">
        <header className="flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-2 md:hidden">
          <Link href="/app" aria-label={`${salon} on Chairvana, home`} className="flex min-w-0 items-center gap-2">
            <BrandMark className="h-7 w-auto shrink-0 dark:text-water" />
            <span className="min-w-0 truncate font-semibold">{salon}</span>
          </Link>
          {canSwitch && <Link href="/app/switch" aria-current={current === "/app/switch" ? "page" : undefined} className="shrink-0 rounded-lg border border-line px-3 py-2 text-sm">Switch salon</Link>}
        </header>
        <TabBar tabs={tabs} current={current} moreGroups={moreGroups} label="Staff navigation" staff />
        {!accountInContent && <div className="hidden px-6 pt-4 md:flex md:justify-end lg:px-8">
          <StaffAccount salon={salon} name={name} canSwitch={canSwitch} current={current} />
        </div>}
        <div id="staff-content" tabIndex={-1}>{children}</div>
      </div>
    </div>
  );
}

function RailLink({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link href={href} aria-current={active ? "page" : undefined}
      className={`flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-water ${active ? "bg-white/20 font-semibold" : "hover:bg-white/10"}`}>
      {children}
    </Link>
  );
}

export function StaffAccount({ salon, name, canSwitch, current }: { salon: string; name: string; canSwitch: boolean; current?: string }) {
  const initials = name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]).join("").toUpperCase();
  return (
    <div className="hidden min-w-0 flex-wrap items-center gap-2 md:flex">
      {canSwitch ? <Link href="/app/switch" aria-current={current === "/app/switch" ? "page" : undefined} aria-label={`Switch salon, current salon ${salon}`} className="rounded-xl border border-line bg-surface px-3 py-3 text-sm font-semibold break-words hover:border-muted">{salon} <span aria-hidden="true">⌄</span></Link>
        : <span className="rounded-xl border border-line bg-surface px-3 py-3 text-sm font-semibold break-words">{salon}</span>}
      <Link href="/app/account" aria-current={current === "/app/account" ? "page" : undefined} aria-label="Account" className="grid size-11 shrink-0 place-items-center rounded-full border border-line bg-surface text-sm font-semibold hover:border-muted">{initials || "A"}</Link>
    </div>
  );
}
