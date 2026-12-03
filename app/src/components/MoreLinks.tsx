"use client";

import Link from "next/link";
import { useState } from "react";
import type { StaffLink } from "@/lib/staff/navigation";

export default function MoreLinks({ groups, current, searchable }: {
  groups: { label: string; links: StaffLink[] }[];
  current: string;
  searchable: boolean;
}) {
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const matches = groups.map(({ label, links }) => ({
    label, links: links.filter((link) => `${label} ${link.label}`.toLowerCase().includes(term)),
  })).filter(({ links }) => links.length);
  return (
    <>
      {searchable && <div className="sticky top-0 border-b border-line bg-surface p-2">
        <input value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search staff menu" placeholder="Search menu" type="search"
          className="min-h-11 w-full rounded-lg border border-line bg-background px-2 text-base" />
      </div>}
      {matches.length === 0 && <p role="status" className="p-4 text-sm text-muted">No matching tools.</p>}
      {matches.map(({ label, links }) => (
        <div key={label} className="border-line [&+div]:border-t">
          {label && <p className="px-4 pt-3 text-xs font-semibold text-muted">{label}</p>}
          {links.map((link) => {
            const active = current === link.href || (link.href !== "/app" && current.startsWith(`${link.href}/`));
            return <Link key={link.href} href={link.href} aria-current={active ? "page" : undefined}
              className={`block px-4 py-3 text-sm focus-visible:outline-2 focus-visible:-outline-offset-2 ${active ? "bg-background font-semibold" : "hover:bg-background"}`}>{link.label}</Link>;
          })}
        </div>
      ))}
    </>
  );
}
