import Link from "next/link";

const TABS = [
  { href: "/app/supplies", label: "Shop" },
  { href: "/app/supplies/cart", label: "Cart" },
  { href: "/app/supplies/orders", label: "Orders" },
  { href: "/app/supplies/account", label: "Account" },
];

export default function SuppliesNav({ current }: { current: string }) {
  return (
    <nav aria-label="Supplies" className="flex flex-wrap gap-2">
      {TABS.map((t) => <Link key={t.href} href={t.href} aria-current={current === t.href ? "page" : undefined} className={`rounded-full px-3 py-1.5 text-sm font-semibold ${current === t.href ? "bg-foreground text-background" : "border border-line"}`}>{t.label}</Link>)}
    </nav>
  );
}
