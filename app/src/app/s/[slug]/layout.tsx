import Link from "next/link";
import { BrandMark } from "@/components/Brand";

export default function PublicSalonLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="public-salon">
      {children}
      <footer className="mx-auto flex max-w-5xl justify-center px-4 pb-24 pt-5 text-xs text-muted lg:pb-5">
        <Link href="/" className="inline-flex min-h-10 items-center gap-2 hover:underline">
          <BrandMark className="h-4 w-auto dark:text-water" />
          Powered by Chairvana
        </Link>
      </footer>
    </div>
  );
}
