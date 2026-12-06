import Link from "next/link";

const TABS = [
  { href: "/hq/finance", label: "Owed to us" },
  { href: "/hq/finance/payments", label: "Payments" },
  { href: "/hq/finance/accounts", label: "Account health" },
  { href: "/hq/finance/tax", label: "Sales tax" },
  { href: "/hq/finance/export", label: "QuickBooks" },
  { href: "/hq/finance/loyalty", label: "Loyalty" },
  { href: "/hq/payouts", label: "Salon payouts" },
];

export default function FinanceNav({ current }: { current: string }) {
  return <nav aria-label="Finance" className="flex flex-wrap gap-2">{TABS.map((t) => <Link key={t.href} href={t.href} aria-current={current === t.href ? "page" : undefined} className={`rounded-full px-3 py-1.5 text-sm font-semibold ${current === t.href ? "bg-foreground text-background" : "border border-line"}`}>{t.label}</Link>)}</nav>;
}
