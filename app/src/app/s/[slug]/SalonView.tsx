import Link from "next/link";
import SiteFooter from "@/components/SiteFooter";
import { BrandMark } from "@/components/Brand";
import { SalonLogo } from "@/components/SalonLogo";
import Stars, { RatingSummary } from "@/components/Stars";
import { accentStyle, coverPosition } from "@/lib/branding";
import type { SalonProfile } from "@/lib/data/salon-profile";
import { duration, money } from "@/lib/format";
import type { Promo } from "@/lib/promo/promo";
import PublicOffer from "./PublicOffer";
import type { loadPublicReviews } from "@/lib/reviews/server";
import { formatMinutes, parseHHMM, tzAbbrev, WEEKDAY_KEYS } from "@/lib/time/zone";
import type { WalkinSettings } from "@/lib/walkins/engine";
import type { loadLine } from "@/lib/walkins/server";
import PreferButton from "./PreferButton";
import SaveSalonButton from "./SaveSalonButton";
import SectionPills, { type Pill } from "./SectionPills";
import ShopButton from "./ShopButton";
import VisitLinks from "./VisitLinks";
import ShareButton from "./ShareButton";

const DAY = { sun: "Sunday", mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday" } as const;

export type SalonViewProps = {
  s: SalonProfile;
  stylistId?: string;
  offer?: Promo | null;
  /** Signed-in client's saved salon and stylist (null when not signed in as a client). */
  pref: { business: string | null; staff: string | null } | null;
  hasLine: boolean;
  walk: WalkinSettings | null;
  line: Awaited<ReturnType<typeof loadLine>> | null;
  reviews: Awaited<ReturnType<typeof loadPublicReviews>> | null;
};

/** A salon's public page: cover, services, team, work, reviews, details and booking (also at /demo/salon with sample data). */
export function SalonView({ s, stylistId, pref, hasLine, walk, line, reviews, offer }: SalonViewProps) {
  const focus = s.stylists.find((x) => x.id === stylistId) ?? null;
  // Stylists whose public profile the salon turned off still take bookings; they're just not featured.
  const team = s.stylists.filter((x) => x.profilePublic);
  const address = [s.street, [[s.city, s.state].filter(Boolean).join(", "), s.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const map = address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${s.name} ${address}`)}` : null;
  const tz = tzAbbrev(new Date(), s.timezone);
  // The week's hours for the Hours pop-up, with today marked (in the salon's time zone).
  const hoursRows = WEEKDAY_KEYS.map((k) => {
    const h = s.hours[k];
    return { key: k, day: DAY[k], text: h ? `${formatMinutes(parseHHMM(h[0]))} – ${formatMinutes(parseHHMM(h[1]))}` : "Closed", closed: !h };
  });
  const todayKey = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: s.timezone }).format(new Date()).toLowerCase().slice(0, 3);
  const services = focus?.serviceIds ? s.services.filter((x) => focus.serviceIds!.includes(x.id)) : s.services;
  const cats = [...new Set(services.map((x) => x.category))];
  // Walk-ins only: the line instead of booking.
  const only = walk?.mode === "only";
  // Online booking (or the online line) turned off: point guests to a call instead.
  const canBook = only ? hasLine : s.bookingOpen;
  const tel = s.phone ? `tel:${s.phone.replace(/[^\d+]/g, "")}` : null;
  const book = (q = "") => (!canBook ? tel ?? "#details" : only ? `/s/${s.slug}/line${q}` : `/s/${s.slug}/book${q}`);

  const rated = reviews && reviews.summary.count > 0 ? reviews : null;
  const place = [s.city, s.state].filter(Boolean).join(", ");

  const bookLabel = !canBook ? (tel ? "Call to book" : "Details") : only ? "Join the line" : focus ? `Book with ${focus.name.split(" ")[0]}` : "Book now";
  const bookHref = book(focus ? `?staff=${focus.id}` : "");
  // Tabs only for sections that are on the page, in the order they appear.
  const portfolioId = s.photos.length > 0 || s.stories.length > 0 ? "portfolio" : null;
  const pills: Pill[] = [
    { label: "Services", section: "services", icon: "services" },
    ...(team.length > 1 ? [{ label: "Team", section: "team", icon: "team" as const }] : []),
    ...(portfolioId ? [{ label: "Work", section: "portfolio", icon: "work" as const }] : []),
    ...(rated ? [{ label: "Reviews", section: "reviews", icon: "reviews" as const }] : []),
    { label: "Details", section: "details", icon: "info" },
  ];
  // The salon's shops: its own online store and any outside shop links.
  const shops = [
    ...(s.shopOpen ? [{ label: "Our online store", href: `/s/${s.slug}/shop`, external: false }] : []),
    ...s.shopLinks.map((l) => ({ label: l.label, href: `/s/${s.slug}/go/${l.key}`, external: true })),
  ];
  const accent = accentStyle(s.branding);

  return (
    <>
      <div style={accent} data-booking-accent={s.branding.accent ? "" : undefined}>
      {/* The salon's cover runs behind everything up to the bottom of the name panel. */}
      <header className="brand-dark relative isolate overflow-hidden" style={accent}>
        {s.coverUrl ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- salon's own cover photo */}
            <img src={s.coverUrl} alt="" className="absolute inset-0 -z-20 size-full object-cover" style={{ objectPosition: coverPosition(s.branding) }} />
            <div className="absolute inset-0 -z-10 bg-linear-to-b from-black/45 via-black/5 via-35% to-[#19141b]" aria-hidden="true" />
          </>
        ) : (
          <div className="pointer-events-none absolute -right-10 -top-6 -z-10 opacity-[0.08]" aria-hidden="true">
            <svg viewBox="0 0 200 200" className="size-72"><circle cx="100" cy="100" r="98" fill="none" stroke="#b9dcf2" strokeWidth="1" /><circle cx="100" cy="100" r="70" fill="none" stroke="#f5efe6" strokeWidth="1" /><circle cx="100" cy="100" r="42" fill="none" stroke="#b9dcf2" strokeWidth="1" /></svg>
          </div>
        )}
        <div className={`mx-auto flex max-w-2xl flex-col px-4 pb-4 pt-[max(0.75rem,env(safe-area-inset-top))] sm:pb-5 text-[#f5efe6] ${s.coverUrl ? "min-h-[min(46svh,24rem)] sm:min-h-[28rem]" : ""}`}>
          <div className="flex items-center justify-between gap-3">
            <Link href="/find" className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-white/15 bg-black/35 px-4 text-sm font-medium backdrop-blur focus-visible:outline-2 focus-visible:outline-offset-2">
              <span aria-hidden="true">‹</span> Find a salon
            </Link>
            <ShareButton title={s.name} />
          </div>
          <div className={s.coverUrl ? "flex-1" : "h-8"} aria-hidden="true" />
          <section
            aria-label={s.name}
            className="salon-identity mt-4 rounded-3xl border-2 px-4 py-3 [text-shadow:0_1px_12px_rgb(0_0_0/0.55)] sm:p-5"
          >
            <div className="@container">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-3 sm:gap-x-4">
              {/* The salon's own logo when it's a transparent PNG; otherwise the Chairvana mark. */}
              <div className="flex shrink-0 items-center self-stretch border-r border-white/25 pr-3 @max-[16.5rem]:border-r-0 sm:pr-4">
                {s.logoUrl && s.branding.logoTransparent ? (
                  <SalonLogo url={s.logoUrl} name={s.name} look={{ logoStyle: "free", logoTint: s.branding.logoTint }} tileClass="" freeClass="h-16 w-auto max-w-[28vw] sm:h-24 sm:max-w-56" />
                ) : (
                  <span className="flex w-16 flex-col items-center gap-1.5 sm:w-20">
                    <BrandMark className="h-11 w-auto text-water drop-shadow-[0_2px_10px_rgba(0,0,0,0.55)] sm:h-14" />
                    <span className="text-xs font-semibold tracking-wide sm:text-sm">Chairvana</span>
                  </span>
                )}
              </div>
              <div className="min-w-[11rem] flex-1">
                <h1 className="text-[1.7rem] leading-tight font-extrabold tracking-tight wrap-anywhere sm:text-4xl">{s.name}</h1>
                <span className="booking-stroke mt-1.5 block h-1 w-14 rounded-full" aria-hidden="true" />
                {(place || address) && (
                  <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-0">
                    {place && <p className="text-base text-[#eee1ea]">{place}</p>}
                    <VisitLinks show="directions" name={s.name} address={address || null} />
                  </div>
                )}
                {rated && (
                  <a href="#reviews" aria-label={`${rated.summary.average} stars from ${rated.summary.count} review${rated.summary.count === 1 ? "" : "s"}`} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg text-base focus-visible:outline-2 focus-visible:outline-offset-2">
                    <svg viewBox="0 0 24 24" className="size-5 text-amber-400" fill="currentColor" aria-hidden="true"><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z" /></svg>
                    <span className="font-bold">{rated.summary.average}</span>
                    <span className="text-[#eee1ea]">
                      ({rated.summary.count}<span> review{rated.summary.count === 1 ? "" : "s"}</span>)
                    </span>
                  </a>
                )}
                <div className="flex flex-wrap items-center gap-x-5 gap-y-0">
                  <VisitLinks show="hours" name={s.name} hours={hoursRows} today={todayKey} tz={tz} />
                  <SaveSalonButton businessId={s.id} signedIn={!!pref} saved={pref?.business === s.id} />
                </div>
              </div>
            </div>
            </div>
            {line && (
              <p className="mt-3 border-t border-white/20 pt-3 text-sm">
                {only ? "Walk-ins only, no appointment needed." : "Walk-ins welcome."} Current wait: <strong>{line.anyone.wait}</strong>
                {line.waiting.length ? ` · ${line.waiting.length} in line` : ""}
              </p>
            )}
          </section>
          {/* Wider screens: the booking button sits here; phones get the bar at the bottom. */}
          <div className="mt-4 hidden flex-wrap items-center gap-2 sm:flex">
            <Link href={bookHref} className="booking-continue inline-flex min-h-12 items-center rounded-2xl px-6 text-base font-bold focus-visible:outline-2 focus-visible:outline-offset-2">
              {bookLabel}
            </Link>
            {shops.length > 0 && <ShopButton shops={shops} className="min-h-12 rounded-2xl px-6 text-base" />}
            {line && !only && walk?.joinOnline && <Link href={`/s/${s.slug}/line`} className="inline-flex min-h-12 items-center rounded-2xl border border-white/25 bg-black/30 px-5 text-sm backdrop-blur">Walk in: {line.anyone.wait}</Link>}
          </div>
        </div>
      </header>

      <SectionPills pills={pills} />

    <main className="mx-auto max-w-2xl space-y-10 px-4 pt-4 pb-6 sm:pt-6 sm:pb-10">
      {offer && <PublicOffer slug={s.slug} offer={offer} />}
      <section id="services" className="scroll-mt-20">
        <SectionTitle>{focus ? `${focus.name.split(" ")[0]}'s services` : "Services"}</SectionTitle>
        {focus && <p className="mt-2 text-sm"><Link href={`/s/${s.slug}#services`} className="underline">Show all services</Link></p>}
        {line && !only && walk?.joinOnline && <p className="mt-3 text-sm sm:hidden"><Link href={`/s/${s.slug}/line`} className="underline">Walk in instead: {line.anyone.wait} wait</Link></p>}
        {cats.map((c) => (
          <div key={c} className="mt-4">
            <h3 className="text-sm font-bold tracking-wide text-muted uppercase">{c}</h3>
            <ul className="mt-2 space-y-3">
              {services.filter((x) => x.category === c).map((x) => (
                <li key={x.id} className="salon-service bg-surface flex flex-wrap items-center gap-x-3 gap-y-3 rounded-2xl border-2 py-4 pr-3 pl-4 sm:gap-x-4 sm:pr-4">
                  <span className="min-w-0 flex-1 basis-[8rem]">
                    <span className="block text-lg leading-snug font-bold">{x.name}</span>
                    {x.description && <span className="mt-0.5 block text-sm text-muted">{x.description}</span>}
                  </span>
                  <span className="ml-auto flex shrink-0 items-center gap-3 sm:gap-4">
                    <span className="salon-service-price min-w-[4.75rem] border-l pl-3 text-center sm:min-w-[5.5rem] sm:pl-4">
                      <span className="block font-bold tabular-nums">{x.price_type === "free" ? "Free" : `${x.price_type === "starting_at" ? "From " : ""}${money(x.price_cents)}`}</span>
                      <span className="block text-sm text-muted">{duration(x.active_min + x.processing_min + x.finish_min)}</span>
                    </span>
                    {canBook && (
                      <Link href={book(`?services=${x.id}${focus ? `&staff=${focus.id}` : ""}`)} className="booking-continue inline-flex min-h-11 items-center rounded-xl px-4 font-bold focus-visible:outline-2 focus-visible:outline-offset-2 sm:px-5" aria-label={`Book ${x.name}`}>
                        Book
                      </Link>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {services.length === 0 && <p className="mt-3 text-sm text-muted">Services coming soon.</p>}
      </section>

      {team.length > 1 && (
        <section id="team" className="scroll-mt-20">
          <SectionTitle>Team</SectionTitle>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {team.map((x) => (
              <li key={x.id} className={`flex gap-3 rounded-2xl border bg-surface p-3 ${focus?.id === x.id ? "border-foreground" : "border-line"}`}>
                <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-background font-semibold">{x.name.split(" ").map((w) => w[0]).slice(0, 2).join("")}</span>
                <span className="min-w-0">
                  <span className="block font-semibold">{x.name}</span>
                  {x.title && <span className="block text-sm text-muted">{x.title}</span>}
                  {x.bio && <span className="mt-1 block text-sm">{x.bio}</span>}
                  {x.specialties.length > 0 && <span className="mt-1 block text-xs text-muted">{x.specialties.join(" · ")}</span>}
                  <span className="mt-2 flex flex-wrap items-center gap-3 text-sm">
                    {canBook && <Link href={book(`?staff=${x.id}`)} className="font-semibold underline">Book</Link>}
                    <Link href={`/s/${s.slug}/stylists/${x.id}`} className="underline">Profile</Link>
                    <Link href={`/s/${s.slug}?stylist=${x.id}#services`} className="underline">Services</Link>
                    {pref && <PreferButton businessId={s.id} staffId={x.id} label={`Make ${x.name.split(" ")[0]} my stylist`} active={pref.staff === x.id} />}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {s.stories.length > 0 && (
        <section id="portfolio" className="scroll-mt-20 space-y-3">
          <SectionTitle>Our work</SectionTitle>
          {s.photos.length > 0 && <h3 className="text-sm font-bold tracking-wide text-muted uppercase">Featured looks</h3>}
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {s.stories.map((st) => (
              <li key={st.slug}>
                <Link href={`/s/${s.slug}/looks/${st.slug}`} className="group block space-y-1">
                  {/* eslint-disable-next-line @next/next/no-img-element -- salon's own photos */}
                  <img src={st.afterUrl} alt={st.title} className="aspect-[4/5] w-full rounded-2xl object-cover transition group-hover:scale-[1.02]" loading="lazy" />
                  <span className="block font-semibold">{st.title}</span>
                  {st.staffId && <span className="block text-xs text-muted">by {s.stylists.find((x) => x.id === st.staffId)?.name ?? s.name}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {s.photos.length > 0 && (
        <section id={s.stories.length ? undefined : "portfolio"} className="scroll-mt-20 space-y-3">
          {s.stories.length > 0 ? <h3 className="text-sm font-bold tracking-wide text-muted uppercase">Portfolio</h3> : <SectionTitle>Our work</SectionTitle>}
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {s.photos.map((p) => (
              <li key={p.id} className="overflow-hidden rounded-2xl">
                <a href={p.url} target="_blank" rel="noreferrer" className="relative block">
                  {/* eslint-disable-next-line @next/next/no-img-element -- salon's own photos */}
                  <img src={p.url} alt={p.caption ?? `Work by ${s.name}`} className="aspect-square w-full object-cover transition hover:scale-[1.02]" loading="lazy" />
                  {p.caption && <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-3 pb-2 pt-6 text-xs text-white">{p.caption}</span>}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      {rated && (
        <section id="reviews" className="scroll-mt-20 space-y-4">
          <SectionTitle>Reviews</SectionTitle>
          <RatingSummary {...rated.summary} />
          <ul className="space-y-3">
            {rated.list.map((r) => (
              <li key={r.id} className="rounded-2xl border border-line bg-surface p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-2">
                    <span className="font-semibold">{r.name}</span>
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">Confirmed client</span>
                  </span>
                  <Stars value={r.rating} />
                </div>
                <p className="mt-1 text-xs text-muted">
                  {new Date(r.at).toLocaleDateString("en-US", { timeZone: s.timezone, month: "short", day: "numeric", year: "numeric" })}
                  {r.services ? ` · ${r.services}` : ""}
                  {r.staff ? ` · with ${r.staff}` : ""}
                </p>
                {r.body && <p className="mt-2 whitespace-pre-wrap">{r.body}</p>}
                {r.reply && (
                  <div className="mt-3 rounded-xl bg-background p-3 text-sm">
                    <p className="text-xs font-semibold text-muted">Reply from {s.name}</p>
                    <p className="whitespace-pre-wrap">{r.reply}</p>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section id="details" className="scroll-mt-20 space-y-4">
        <SectionTitle>Details</SectionTitle>
        {s.about && <p className="whitespace-pre-wrap">{s.about}</p>}
        {Object.keys(s.social).length > 0 && (
          <p className="flex flex-wrap gap-2 text-sm">
            {(["instagram", "facebook", "tiktok", "website"] as const)
              .filter((k) => s.social[k] && /^https?:\/\//.test(s.social[k]))
              .map((k) => (
                <a key={k} href={s.social[k]} target="_blank" rel="noreferrer" className="rounded-full border border-line px-3 py-1.5">
                  {{ instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", website: "Website" }[k]}
                </a>
              ))}
          </p>
        )}
        {(address || s.phone) && (
          <div className="space-y-1 text-sm">
            {address && <p>{map ? <a href={map} target="_blank" rel="noreferrer" className="underline">{address}</a> : address}</p>}
            {s.phone && <p><a href={`tel:${s.phone.replace(/[^\d+]/g, "")}`} className="underline">{s.phone}</a></p>}
          </div>
        )}
        <div>
          <h3 className="font-semibold">Hours ({tz})</h3>
          <ul className="mt-1 text-sm">
            {WEEKDAY_KEYS.map((k) => {
              const h = s.hours[k];
              return (
                <li key={k} className="flex justify-between border-b border-line py-1.5">
                  <span>{DAY[k]}</span>
                  <span className="font-mono">{h ? `${formatMinutes(parseHHMM(h[0]))} – ${formatMinutes(parseHHMM(h[1]))}` : "Closed"}</span>
                </li>
              );
            })}
          </ul>
        </div>
      </section>
    </main>

      <div className={`salon-book-bar fixed inset-x-0 bottom-0 z-30 grid gap-2 border-t border-line bg-background/95 px-3 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur sm:hidden ${shops.length ? "grid-cols-[3fr_2fr]" : ""}`}>
        <Link href={bookHref} className="booking-continue flex min-h-13 items-center justify-center rounded-2xl px-2 text-center text-lg leading-tight font-bold focus-visible:outline-2 focus-visible:outline-offset-2">
          {bookLabel}
        </Link>
        {shops.length > 0 && <ShopButton shops={shops} up className="min-h-13 w-full rounded-2xl px-2 text-base" />}
      </div>
      <SiteFooter />
      </div>
    </>
  );
}

/** A section heading with the short accent stroke under it. */
function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-3xl leading-tight font-extrabold tracking-tight">
      {children}
      <span className="booking-stroke mt-1.5 block h-1 w-12 rounded-full" aria-hidden="true" />
    </h2>
  );
}
