import Link from "next/link";

/** Size choices above a printable card; the chosen one is bold. Hidden when printing. */
export default function PrintSizes({ base, current, sizes }: { base: string; current: string; sizes: { key: string; label: string }[] }) {
  const join = base.includes("?") ? "&" : "?";
  return (
    <nav aria-label="Print size" className="no-print print:hidden mb-4 flex flex-wrap justify-center gap-2 font-sans text-sm">
      {sizes.map((s) => (
        <Link key={s.key} href={`${base}${join}size=${s.key}`} aria-current={current === s.key ? "page" : undefined}
          className={`rounded-full border px-3 py-1.5 ${current === s.key ? "border-black bg-black text-white" : "border-neutral-400"}`}>{s.label}</Link>
      ))}
    </nav>
  );
}
