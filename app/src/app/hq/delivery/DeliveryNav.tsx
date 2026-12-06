import Link from "next/link";

export default function DeliveryNav({ current, manage }: { current: string; manage: boolean }) {
  const tabs = [{ href: "/hq/delivery", label: "Run" }, ...(manage ? [{ href: "/hq/delivery/routes", label: "Routes" }] : [])];
  if (tabs.length < 2) return null;
  return <nav aria-label="Delivery" className="flex flex-wrap gap-2">{tabs.map((t) => <Link key={t.href} href={t.href} aria-current={current === t.href ? "page" : undefined} className={`rounded-full px-3 py-1.5 text-sm font-semibold ${current === t.href ? "bg-foreground text-background" : "border border-line"}`}>{t.label}</Link>)}</nav>;
}
