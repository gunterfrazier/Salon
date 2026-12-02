import { cookies } from "next/headers";
import Link from "next/link";
import Image from "next/image";
import PublicHeader from "@/components/PublicHeader";
import SiteFooter from "@/components/SiteFooter";
import { BOOKING_COPY } from "@/lib/site";

const appointment = [
  { title: "Book from your salon’s link", detail: "A guest selects All Over Color + Style and books an available time from their browser." },
  { title: "Fill a cancellation", detail: "If a slot opens, eligible clients on the waitlist can receive a link to claim it." },
  { title: "Get ready for the appointment", detail: "Open the client’s history to see the last color formula and the products you used." },
];

export default async function Home() {
  const inApp = (await cookies()).getAll().some((cookie) => cookie.name.startsWith("sb-") && cookie.name.includes("-auth-token"));

  return (
    <>
      <PublicHeader current="/" account={{ href: "/app", label: inApp ? "Open app" : "Sign in" }} />
      <main className="mx-auto max-w-6xl px-4 sm:px-6">
        <section className="grid gap-8 py-10 md:grid-cols-2 md:items-center md:gap-10 md:py-16" aria-labelledby="hero-title">
          <div>
            <h1 id="hero-title" className="public-heading max-w-lg text-[clamp(2.5rem,7vw,4.5rem)] leading-[1.04] font-extrabold tracking-tight">
              {BOOKING_COPY.headline}
            </h1>
            <p className="mt-4 max-w-md text-base leading-relaxed text-muted sm:text-lg">{BOOKING_COPY.description}</p>
            <div className="mt-6 flex flex-wrap gap-2">
              <Link href="/demo" className="staff-primary px-4 text-base">Try a sample salon</Link>
              <Link href="/join" className="staff-control px-4">Join early access</Link>
              <Link href="/find" className="staff-control px-4">Find a salon</Link>
            </div>
          </div>

          <figure className="relative isolate flex min-h-[19rem] items-end overflow-hidden rounded-3xl border border-line bg-[#2c182d] p-3 text-[#f5f0e7] sm:min-h-[24rem] sm:p-5">
            <Image src="/brand/sample-salon.webp" alt="" fill preload
              sizes="(min-width: 1152px) 532px, (min-width: 768px) 50vw, 100vw"
              className="-z-20 object-cover object-center" />
            <span aria-hidden="true" className="absolute inset-0 -z-10 bg-linear-to-t from-[#201020]/85 via-transparent to-transparent" />
            <figcaption className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-2xl border border-white/20 bg-[#2c182d] p-4 sm:p-5">
              <div>
                <p className="text-sm text-[#cfbdcc]">Sample salon</p>
                <p className="font-bold">Book an appointment</p>
              </div>
              <Link href="/demo/book" className="inline-flex min-h-11 items-center rounded-xl bg-water px-4 text-sm font-bold text-[#2c182d] hover:bg-water/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-water">
                Try booking
              </Link>
            </figcaption>
          </figure>
        </section>

        <section className="grid items-start gap-6 rounded-3xl border border-line bg-surface p-4 sm:p-7 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]" aria-labelledby="appointment-title">
          <div>
            <h2 id="appointment-title" className="public-heading text-2xl font-bold tracking-tight">A color appointment, start to finish</h2>
            <Image
              src="/brand/sample-today.png"
              alt="Sample Today screen with the next color appointment, previous formula, and stock check"
              width={1200}
              height={630}
              sizes="(min-width: 1152px) 608px, (min-width: 1024px) 56vw, 90vw"
              className="mt-4 h-auto w-full rounded-xl border border-line"
            />
          </div>
          <ol className="grid gap-3">
            {appointment.map(({ title, detail }) => (
              <li key={title} className="rounded-xl border border-line bg-background p-4">
                <h3 className="font-semibold dark:text-water">{title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted">{detail}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="mt-10 grid gap-4 border-t border-line py-8 md:grid-cols-3 md:gap-8" aria-labelledby="early-access-title">
          <h2 id="early-access-title" className="public-heading text-2xl font-bold tracking-tight">What to expect in early access</h2>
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
