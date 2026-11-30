import Link from "next/link";
import type { Metadata } from "next";
import { BrandMark, Wordmark } from "@/components/Brand";

export const metadata: Metadata = {
  title: "Try a sample salon",
  description: "Explore guest booking and the stylist’s Today screen in a fictitious Chairvana salon.",
};

export default function DemoLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <Link href="/" aria-label="Chairvana home" className="flex items-center gap-2">
            <BrandMark className="h-7 w-auto dark:text-water" />
            <Wordmark />
          </Link>
          <Link href="/demo" className="py-2 text-sm font-semibold underline">Reset demo</Link>
        </div>
      </header>
      <p className="mx-auto max-w-6xl px-4 pt-4 text-sm text-muted">Sample salon. Your actions here stay in the demo.</p>
      {children}
    </>
  );
}
