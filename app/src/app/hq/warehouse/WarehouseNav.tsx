import Link from "next/link";

const TABS = [
  { href: "/hq/warehouse", label: "Stock" },
  { href: "/hq/warehouse/pos", label: "Purchase orders" },
  { href: "/hq/warehouse/lots", label: "Lot lookup" },
  { href: "/hq/warehouse/kiosk", label: "Kiosks and lockers" },
];

export default function WarehouseNav({ current }: { current: string }) {
  return <nav aria-label="Warehouse" className="flex flex-wrap gap-2">{TABS.map((t) => <Link key={t.href} href={t.href} aria-current={current === t.href ? "page" : undefined} className={`rounded-full px-3 py-1.5 text-sm font-semibold ${current === t.href ? "bg-foreground text-background" : "border border-line"}`}>{t.label}</Link>)}</nav>;
}
