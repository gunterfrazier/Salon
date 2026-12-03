import Link from "next/link";
import { BrandMark, Wordmark } from "./Brand";
import { Icon, TabBar, type Tab } from "./TabBar";

import { pinnedStaffLinks, staffLinkGroups, type StaffLink } from "@/lib/staff/navigation";

const icons: Record<string, Tab["icon"]> = {
  "/app/today": "today", "/app/calendar": "calendar", "/app/clients": "clients",
  "/app/sell": "sell", "/app/waitlist": "waitlist", "/app/clock": "waitlist",
  "/app/front-desk": "book", "/app/inbox": "inbox", "/app/reports": "reports",
  "/app/team": "clients", "/app/approvals": "book",
};

export function StaffFrame({ links, current, salon, name, canSwitch, role, accountInContent = false, children }: {
  links: readonly StaffLink[];
  current: string;
  salon: string;
  name: string;
  canSwitch: boolean;
  role?: string;
  accountInContent?: boolean;
  children: React.ReactNode;
}) {
  const pinned = pinnedStaffLinks(links, role);
  const primaryLinks = pinned.slice(0, 6);
  const tabs = pinned.slice(0, 4).map((link) => ({ ...link, icon: icons[link.href] ?? "more" as const }));
  const moreGroups = staffLinkGroups([
    ...links.filter(({ href }) => !tabs.some((tab) => tab.href === href)),
    { href: "/app/account", label: "Account" },
  ]);
  const extraGroups = staffLinkGroups(links.filter(({ href }) => !primaryLinks.some((link) => link.href === href)));
  const active = (href: string) => current === href || current.startsWith(`${href}/`);

  const shortcuts = pinned.filter(({ href }) => ["/app/front-desk", "/app/inbox", "/app/reports", "/app/approvals", "/app/clock", "/app/sell"].includes(href)).slice(0, 4);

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
            {primaryLinks.map(({ href, label }) => (
              <RailLink key={href} href={href} active={active(href)}>
                <Icon name={icons[href] ?? "more"} className={`size-5 shrink-0 ${current === href ? "text-water" : ""}`} />
                {label}
              </RailLink>
            ))}
            {extraGroups.map(({ label, links: group }) => (
              <details key={label} className="border-t border-white/15" open={group.some(({ href }) => active(href))}>
                <summary className="cursor-pointer rounded-xl px-3 py-2.5 text-sm font-semibold hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-water">{label}</summary>
                {group.map(({ href, label }) => <RailLink key={href} href={href} active={active(href)}>{label}</RailLink>)}
              </details>
            ))}
          </nav>
        </div>
      </aside>
      <div className="min-w-0">
        <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-line bg-surface px-4 py-2 md:hidden">
          <Link href="/app" aria-label={`${salon} on Chairvana, home`} className="flex min-w-0 flex-1 basis-40 items-center gap-2">
            <BrandMark className="h-7 w-auto shrink-0 dark:text-water" />
            <span className="min-w-0 wrap-anywhere font-semibold">{salon}</span>
          </Link>
          {canSwitch && <Link href="/app/switch" aria-current={current === "/app/switch" ? "page" : undefined} className="staff-control shrink-0">Switch salon</Link>}
        </header>
        <TabBar tabs={tabs} current={current} moreGroups={moreGroups} label="Staff navigation" staff />
        {!accountInContent && <div className="hidden px-6 pt-4 md:flex md:justify-end lg:px-8">
          <StaffAccount salon={salon} name={name} canSwitch={canSwitch} current={current} />
        </div>}
        <div id="staff-content" tabIndex={-1}>
          {current === "/app/today" && shortcuts.length > 0 && <nav aria-label="Daily shortcuts" className="mx-auto flex max-w-7xl flex-wrap gap-2 px-4 pt-3 sm:px-6">
            {shortcuts.map(({ href, label }) => <Link key={href} href={href} className="staff-control">{label}</Link>)}
          </nav>}
          {children}
        </div>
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
      {canSwitch ? <Link href="/app/switch" aria-current={current === "/app/switch" ? "page" : undefined} aria-label={`Switch salon, current salon ${salon}`} className="staff-control wrap-anywhere">{salon} <span aria-hidden="true">⌄</span></Link>
        : <span className="rounded-xl border border-line bg-surface px-3 py-3 text-sm font-semibold break-words">{salon}</span>}
      <Link href="/app/account" aria-current={current === "/app/account" ? "page" : undefined} aria-label="Account" className="grid size-11 shrink-0 place-items-center rounded-full border border-line bg-surface text-sm font-semibold hover:border-muted">{initials || "A"}</Link>
    </div>
  );
}
