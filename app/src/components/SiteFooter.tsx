import Link from "next/link";
import { SITE } from "@/lib/site";

/** Footer for public pages: legal links and contact. */
export default function SiteFooter() {
  return (
    <footer className="mx-auto mt-10 max-w-2xl border-t border-line px-4 py-6 text-sm text-muted">
      <nav className="flex flex-wrap gap-x-4 gap-y-2">
        <Link href="/find" className="rounded hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground">Find a salon</Link>
        <Link href="/join" className="rounded hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground">Join early access</Link>
        <Link href="/privacy" className="rounded hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground">Privacy</Link>
        <Link href="/terms" className="rounded hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground">Terms</Link>
        <Link href="/texting" className="rounded hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground">Texting terms</Link>
        <a href={`mailto:${SITE.contactEmail}`} className="rounded hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground">Support</a>
      </nav>
      <p className="mt-3">© {new Date().getFullYear()} {SITE.name}</p>
    </footer>
  );
}
