import Link from "next/link";

const TABS = [
  { href: "/hq/catalog", label: "Products" },
  { href: "/hq/catalog/brands", label: "Brands and vendors" },
  { href: "/hq/catalog/tiers", label: "Price tiers" },
  { href: "/hq/catalog/import", label: "Import a price list" },
];

export default function CatalogNav({ current }: { current: string }) {
  return (
    <nav aria-label="Catalog" className="flex flex-wrap gap-2">
      {TABS.map((t) => <Link key={t.href} href={t.href} aria-current={current === t.href ? "page" : undefined} className={`rounded-full px-3 py-1.5 text-sm font-semibold ${current === t.href ? "bg-foreground text-background" : "border border-line"}`}>{t.label}</Link>)}
    </nav>
  );
}
