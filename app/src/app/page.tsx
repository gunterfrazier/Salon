import { cookies } from "next/headers";
import Link from "next/link";
import Image from "next/image";
import SiteFooter from "@/components/SiteFooter";
import { BrandMark, Wordmark } from "@/components/Brand";
import { BOOKING_COPY } from "@/lib/site";

const appointment = [
  { title: "Book from your salon’s link", detail: "A guest selects All Over Color + Style and books an available time from their browser." },
  { title: "Fill a cancellation", detail: "If a slot opens, eligible clients on the waitlist can receive a link to claim it." },
  { title: "Get ready for the appointment", detail: "Open the client’s history to see the last color formula and the products you used." },
];

export default async function Home() {
  const inApp = (await cookies()).getAll().some((cookie) => cookie.name.startsWith("sb-") && cookie.name.includes("-auth-token"));
  const accountLabel = inApp ? "Open app" : "Sign in";

  return (
    <>
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-4">
          <Link href="/" className="flex min-h-11 items-center gap-3" aria-label="Chairvana home">
            <BrandMark className="h-8 w-auto dark:text-water" />
            <Wordmark className="text-lg" />
          </Link>
          <nav aria-label="Main" className="flex flex-wrap items-center gap-x-4 text-sm font-semibold">
            <Link href="/join" className="py-3 hover:underline">Join early access</Link>
            <Link href="/find" className="py-3 hover:underline">Find a salon</Link>
            <Link href="/app" className="py-3 hover:underline">{accountLabel}</Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5">
        <section className="grid gap-10 py-12 md:grid-cols-2 md:items-center md:py-20" aria-labelledby="hero-title">
          <div>
            <p className="text-sm font-semibold text-muted">Chairvana Booking</p>
            <h1 id="hero-title" className="mt-3 max-w-lg text-5xl leading-[1.02] font-extrabold tracking-tight sm:text-7xl">
              {BOOKING_COPY.headline}
            </h1>
            <p className="mt-5 max-w-md text-lg text-muted">{BOOKING_COPY.description}</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/demo" className="rounded-xl bg-accent px-5 py-3 font-semibold text-on-accent">Try a sample salon</Link>
              <Link href="/join" className="rounded-xl border border-muted px-5 py-3 font-semibold hover:bg-surface">Join early access</Link>
              <Link href="/find" className="rounded-xl border border-muted px-5 py-3 font-semibold hover:bg-surface">Find a salon</Link>
            </div>
          </div>

          <div className="rounded-3xl bg-[#2c182d] p-6 text-[#f5f0e7] sm:p-8">
            <h2 className="text-xl font-bold">A color appointment, start to finish</h2>
            <Image
              src="/brand/sample-today.png"
              alt="Sample Today screen with the next color appointment, previous formula, and stock check"
              width={1200}
              height={630}
              sizes="(min-width: 768px) 40vw, 90vw"
              className="mt-4 h-auto w-full rounded-xl border border-[#795c74]"
            />
            <ol className="mt-5 space-y-3">
              {appointment.map(({ title, detail }) => (
                <li key={title} className="rounded-xl border border-[#795c74] bg-[#3b233b] p-4">
                  <h3 className="font-semibold text-water">{title}</h3>
                  <p className="mt-1 text-sm text-[#eadde6]">{detail}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="grid gap-4 border-t border-line py-10 md:grid-cols-3 md:gap-8" aria-labelledby="early-access-title">
          <h2 id="early-access-title" className="text-2xl font-bold">What to expect in early access</h2>
          <div>
            <h3 className="font-semibold">Getting your salon online</h3>
            <p className="mt-2 text-muted">{BOOKING_COPY.setup} {BOOKING_COPY.pricing}</p>
          </div>
          <div>
            <h3 className="font-semibold">Works in your browser</h3>
            <p className="mt-2 text-muted">{BOOKING_COPY.install} Clients can book from your link without installing anything.</p>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
