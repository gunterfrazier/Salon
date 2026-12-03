export type StaffLink = { href: string; label: string };

const rolePaths: Record<string, readonly string[]> = {
  front_desk: ["front-desk", "calendar", "inbox", "sell", "today", "clients"],
  owner: ["today", "calendar", "reports", "team", "approvals", "clients"],
  manager: ["today", "calendar", "reports", "team", "approvals", "clients"],
  stylist: ["today", "calendar", "clients", "clock"],
  renter: ["today", "calendar", "clients", "sell"],
};

const sections = [
  { label: "Run today", paths: ["today", "calendar", "front-desk", "inbox", "waitlist", "walkins", "clients", "legend"] },
  { label: "Commerce", paths: ["sell", "inventory", "settings/store", "print-station"] },
  { label: "Grow", paths: ["marketing", "reviews", "screens", "ai"] },
  { label: "Manage", paths: ["reports", "team", "locations", "approvals", "activity", "shifts", "clock", "pay", "licenses", "out-sick", "join-salon", "devices"] },
];

export function pinnedStaffLinks(links: readonly StaffLink[], role?: string) {
  const byPath = new Map(links.map((link) => [link.href, link]));
  return [...new Set([...(rolePaths[role ?? ""] ?? rolePaths.stylist), "today", "calendar", "clients", "sell", "waitlist"])]
    .flatMap((path) => {
      const link = byPath.get(`/app/${path}`);
      return link ? [link] : [];
    });
}

export function staffLinkGroups(links: readonly StaffLink[]) {
  const grouped = sections.map(({ label, paths }) => ({
    label,
    links: paths.flatMap((path) => links.filter((link) => link.href === `/app/${path}`)),
  }));
  const covered = new Set(grouped.flatMap((group) => group.links.map((link) => link.href)));
  return [...grouped, { label: "Settings", links: links.filter((link) => !covered.has(link.href)) }]
    .filter(({ links }) => links.length);
}
