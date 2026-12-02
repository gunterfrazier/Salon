import Link from "next/link";

type Shop = { label: string; href: string; external: boolean };

const Bag = () => (
  <svg viewBox="0 0 24 24" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5.5 8h13l-1 12h-11zM9 8V6.5a3 3 0 0 1 6 0V8" />
  </svg>
);

/**
 * "Shop online" in lime beside Book now. One shop opens it straight away;
 * several open a short list to pick from (no script needed).
 */
export default function ShopButton({ shops, className = "", up = false }: { shops: Shop[]; className?: string; up?: boolean }) {
  const cls = `salon-shop inline-flex items-center justify-center gap-1.5 font-bold focus-visible:outline-2 focus-visible:outline-offset-2 ${className}`;
  if (shops.length === 1) {
    const s = shops[0];
    return (
      <Link href={s.href} rel={s.external ? "noopener" : undefined} className={cls}>
        <Bag />
        Shop online
      </Link>
    );
  }
  return (
    <details className="group relative">
      <summary className={`${cls} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
        <Bag />
        Shop online
      </summary>
      <ul className={`absolute right-0 z-40 min-w-56 overflow-hidden rounded-2xl border border-line bg-surface p-1 text-foreground shadow-xl ${up ? "bottom-full mb-2" : "top-full mt-2"}`}>
        {shops.map((s) => (
          <li key={s.href}>
            <Link href={s.href} rel={s.external ? "noopener" : undefined} className="flex min-h-11 items-center justify-between gap-3 rounded-xl px-3 text-sm font-semibold hover:bg-background focus-visible:outline-2 focus-visible:-outline-offset-2">
              {s.label}
              {s.external && <span aria-hidden="true">↗</span>}
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}
