import Link from "next/link";
import { BrandMark, Wordmark } from "./Brand";

const navLink = "inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-semibold hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-water sm:px-3";

export default function PublicHeader({ current, account }: {
  current: "/" | "/find" | "/join" | "/demo";
  account: { href: string; label: string };
}) {
  return (
    <header className="border-b border-line bg-[#2c182d] text-[#f5f0e7]">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 px-4 py-2 sm:px-6">
        <Link href="/" aria-label="Chairvana home" aria-current={current === "/" ? "page" : undefined}
          className="flex min-h-11 items-center gap-2 rounded-lg focus-visible:outline-2 focus-visible:outline-water">
          <BrandMark className="size-7 shrink-0 text-water" />
          <Wordmark className="text-xl" />
        </Link>
        <nav aria-label="Main" className="flex w-full flex-wrap items-center gap-x-1 sm:w-auto">
          <Link href="/join" aria-current={current === "/join" ? "page" : undefined} className={navLink}>For salons</Link>
          <Link href="/demo" aria-current={current === "/demo" ? "page" : undefined} className={navLink}>Demo</Link>
          <Link href="/find" aria-current={current === "/find" ? "page" : undefined}
            className={`${navLink} ${current === "/find" ? "bg-white/10 text-water" : ""}`}>Find a salon</Link>
          <Link href={account.href} className={navLink}>{account.label}</Link>
        </nav>
      </div>
    </header>
  );
}
