import Link from "next/link";

const LINKS = [
  { href: "/app/reports", label: "Overview" },
  { href: "/app/reports/scorecard", label: "Team scorecard" },
  { href: "/app/reports/time", label: "Time in chair" },
  { href: "/app/reports/costs", label: "Costs" },
  { href: "/app/reports/clients", label: "Clients" },
  { href: "/app/reports/builder", label: "Report builder" },
  { href: "/app/reports/close", label: "Daily close" },
];

/** Tabs across the reporting pages. */
export default function ReportsNav({ current }: { current: string }) {
  return (
    <nav aria-label="Reports" className="mx-auto flex max-w-5xl flex-wrap gap-2 px-4 pt-4">
      {LINKS.map((l) => (
        <Link key={l.href} href={l.href} aria-current={current === l.href ? "page" : undefined}
          className={`rounded-full px-4 py-2 text-sm font-semibold ${current === l.href ? "bg-foreground text-background" : "border border-line"}`}>{l.label}</Link>
      ))}
    </nav>
  );
}
