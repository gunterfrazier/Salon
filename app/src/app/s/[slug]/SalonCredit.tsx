import Link from "next/link";
import { BrandMark } from "@/components/Brand";

/** "Powered by Chairvana" at the foot of a salon's pages (kept clear of the phone booking bar in globals.css). */
export default function SalonCredit() {
  return (
    <footer className="salon-credit mx-auto flex max-w-5xl justify-center px-4 pt-5 pb-5 text-xs text-muted">
      <Link href="/" className="inline-flex min-h-10 items-center gap-2 rounded hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground">
        <BrandMark className="h-4 w-auto dark:text-water" />
        Powered by Chairvana
      </Link>
    </footer>
  );
}
