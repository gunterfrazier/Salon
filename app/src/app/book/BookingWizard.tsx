"use client";

import Image from "next/image";
import Link from "next/link";
import { BrandMark } from "@/components/Brand";
import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import SearchControls from "@/components/SearchControls";
import { waterRipple } from "@/components/ripple";
import { cleanFavorites, type Favorites, type Opening, type SearchCriteria } from "@/lib/booking/search";
import type { Hours } from "@/lib/booking/availability";
import { buildBooking, toBookable } from "@/lib/booking/build";
import type { PublicService } from "@/lib/data/public-booking";
import { campaignKey, type CampaignChannel } from "@/lib/promo/campaign";
import { promoDiscounts, promoLabel, type Promo } from "@/lib/promo/promo";
import { duration, money } from "@/lib/format";
import type { PolicySettings } from "@/lib/policy/types";
import type { BundleRule } from "@/lib/pricing/discounts";
import { suggestOrder } from "@/lib/schedule/plan";
import { formatClock, formatDay, formatTime, parseHHMM, toHHMM, tzAbbrev, wallParts, WEEKDAY_KEYS, zonedToUtc, zoneLabel } from "@/lib/time/zone";
import { deviceZone, useViewerZone } from "@/lib/time/viewer";
import AddToCalendar from "@/components/AddToCalendar";
import { NEW_CLIENT_STATE } from "@/lib/ui/standing";
import { asDoneBy, type OwnPrices } from "@/lib/staff/stylists";
import MonthCalendar from "./MonthCalendar";
import { dayCounts, findPublicOpenings, getTimes, joinWaitlistOnline, logBookingStep, previewPromo, submitOnlineBooking, type OnlineBookingResult } from "./actions";

const bookingActions = { dayCounts, findPublicOpenings, getTimes, joinWaitlistOnline, previewPromo, submitOnlineBooking };
export type BookingActions = typeof bookingActions;

const FAV_KEY = "chairvana.favorites.v1";
function readFavorites(): Favorites | null {
  try {
    return cleanFavorites(JSON.parse(localStorage.getItem(FAV_KEY) ?? "null"));
  } catch {
    return null;
  }
}
function writeFavorites(f: Favorites | null) {
  try {
    if (f) localStorage.setItem(FAV_KEY, JSON.stringify(f));
    else localStorage.removeItem(FAV_KEY);
  } catch {
    /* storage unavailable */
  }
}

type Step = "services" | "when" | "details";
const input = "w-full rounded-xl border border-line bg-surface px-4 py-3 text-base";
const STAGES = { consult: 0, chemical: 1, treatment: 2, cut: 3, style: 4, wax: 5, fee: 9 };

/** A service's price on the menu: one price, or "$35–45" when stylists charge differently. */
function priceRange(s: PublicService, stylists: { serviceIds: string[] | null; own?: OwnPrices }[]): string {
  const prices = stylists.filter((x) => !x.serviceIds || x.serviceIds.includes(s.id)).map((x) => x.own?.[s.id]?.price ?? s.price_cents);
  if (!prices.length) return money(s.price_cents);
  const lo = Math.min(...prices);
  const hi = Math.max(...prices);
  return lo === hi ? money(lo) : `${money(lo)}–${money(hi).replace("$", "")}`;
}

export default function BookingWizard({
  salon, business, services, dates, policyLines, initialPicked = [], prefill, stylists = [], initialStaff = null, initialSlot = null, referral = null, offer = null, shopHref, campaign, coverUrl = null, demoActions, layout = "classic", coverFocus = { x: 50, y: 40 } }: {
  /** "photo": on phones, the salon's cover fills the screen behind a rounded booking panel. */
  layout?: "classic" | "photo";
  /** The part of the cover to keep in view on phones (percent from left and top). */
  coverFocus?: { x: number; y: number };
  demoActions?: BookingActions;
  offer?: Promo | null;
  shopHref?: string;
  campaign?: { channel: CampaignChannel; code: string };
  coverUrl?: string | null;
  /** The salon's web address (slug). */
  salon: string;
  business: { name: string; timezone: string; hours: Hours; policy: PolicySettings; rules: BundleRule[] };
  services: PublicService[];
  dates: string[];
  policyLines: string[];
  /** "Book again" from the client portal. */
  initialPicked?: string[];
  /** Signed-in client's details. */
  prefill?: { firstName: string; lastName: string; phone: string; email: string };
  /** Stylists to choose from (shown when there's more than one). */
  stylists?: { id: string; name: string; title: string | null; serviceIds: string[] | null; own?: OwnPrices }[];
  initialStaff?: string | null;
  /** An opening chosen elsewhere (Find): go straight to details. */
  initialSlot?: { date: string; time: string } | null;
  /** Arrived from a friend's referral link. */
  referral?: { code: string; from: string; reward: string } | null;
}) {
  const stylistId = useId();
  const actions = demoActions ?? bookingActions;
  const [staffId, setStaffId] = useState<string>(initialStaff ?? "any");
  const [step, setStep] = useState<Step>(initialSlot && initialPicked.length ? "details" : "services");
  const [picked, setPicked] = useState<string[]>(() => initialPicked.filter((id) => services.some((s) => s.id === id)));
  const photo = layout === "photo";
  /** Phones, photo layout: the full service menu opens from a compact control. */
  const [menuOpen, setMenuOpen] = useState(() => !initialPicked.length);
  const [date, setDate] = useState<string | null>(initialSlot && initialPicked.length ? initialSlot.date : null);
  const [times, setTimes] = useState<string[] | null>(null);
  const [time, setTime] = useState<string | null>(initialSlot && initialPicked.length ? initialSlot.time : null);
  const [f, setF] = useState({ firstName: prefill?.firstName ?? "", lastName: prefill?.lastName ?? "", phone: prefill?.phone ?? "", email: prefill?.email ?? "", notes: "", website: "" });
  const [agreed, setAgreed] = useState(false);
  const [textOk, setTextOk] = useState(false);
  const [quiet, setQuiet] = useState(false);
  const promoRequest = useRef(0);
  const [promoInput, setPromoInput] = useState("");
  const [promo, setPromo] = useState<{ code: string; label: string; saved: number } | null>(null);
  const [promoMsg, setPromoMsg] = useState<string | null>(null);
  const [checkingPromo, startPromo] = useTransition();
  /** Joining the waitlist instead of booking a time. */
  const [waiting, setWaiting] = useState(false);
  const [waitWeeks, setWaitWeeks] = useState(4);
  /** Open start times per day, for the calendar dots. */
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  const [joined, setJoined] = useState<string | null>(null);
  const [criteria, setCriteria] = useState<SearchCriteria>({ weekdays: [], block: "any", start: { kind: "next" } });
  const [openings, setOpenings] = useState<Opening[] | null>(null);
  const [searching, startSearching] = useTransition();
  /** Favorites remembered on this device (shown as instant openings). */
  const [savedFav, setSavedFav] = useState<Favorites | null>(null);
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Extract<OnlineBookingResult, { ok: true }> | null>(null);
  // Days and hours are the salon's; times are shown in the zone of the client's own device.
  const view = useViewerZone(business.timezone);
  const away = view !== business.timezone;
  const at = (d: string, minutes: number) => zonedToUtc(d, minutes, business.timezone);
  /** "4:30 PM EST", with the day too when it falls on another day where the client is. */
  const slotLabel = (d: string, minutes: number, withZone = true) => {
    const t = at(d, minutes);
    const day = wallParts(t, view).date;
    const clock = withZone ? formatTime(t, view) : formatClock(t, view);
    return day === d ? clock : `${formatDay(day, { weekday: "short" })} ${clock}`;
  };
  // Pilot numbers: count each booking step once per visit (live pages only, not the demo or preview).
  const funnelStep = done ? "booked" : step;
  useEffect(() => {
    if (demoActions) return;
    const key = `chairvana.funnel.${salon}.${funnelStep}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {}
    void logBookingStep(salon, funnelStep, layout);
  }, [demoActions, salon, funnelStep, layout]);
  const [loading, startLoading] = useTransition();
  const [saving, startSaving] = useTransition();
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const detailsError = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (step === "details" && error) detailsError.current?.focus();
  }, [error, step]);
  useEffect(() => {
    if (done || joined) resultHeading.current?.focus();
  }, [done, joined]);
  const availabilityRequest = useRef(0);
  const calendarPanel = useRef<HTMLDetailsElement>(null);
  const timeHeading = useRef<HTMLHeadingElement>(null);
  const previousStep = useRef(step);
  useEffect(() => {
    if (previousStep.current === step) return;
    previousStep.current = step;
    (step === "when" && error ? timeHeading.current ?? stepHeading.current : stepHeading.current)?.focus();
  }, [error, step]);

  const byId = useMemo(() => new Map(services.map((s) => [s.id, s])), [services]);
  const groups = useMemo(() => {
    const g = new Map<string, PublicService[]>();
    for (const s of services) g.set(s.category, [...(g.get(s.category) ?? []), s]);
    return [...g.entries()];
  }, [services]);

  // Services in the order they'll be done (color first, then cut, style…).
  const ordered = useMemo(() => suggestOrder(picked.map((id) => toBookable(byId.get(id)!)), STAGES), [picked, byId]);
  // The chosen stylist's own prices and times, when the salon allows them.
  const chosen = useMemo(() => {
    const st = stylists.find((x) => x.id === staffId);
    return st ? { own: st.own ?? {} } : null;
  }, [stylists, staffId]);
  const estimate = useMemo(() => {
    if (!ordered.length) return null;
    try {
      return buildBooking({ services: asDoneBy(ordered, chosen), start: new Date(), rules: business.rules, policy: business.policy, client: NEW_CLIENT_STATE, now: new Date() });
    } catch {
      return null;
    }
  }, [ordered, chosen, business.rules, business.policy]);
  const offerMatches = offer && !referral && !promo && !waiting
    && (!date || ((!offer.startsOn || date >= offer.startsOn) && (!offer.endsOn || date <= offer.endsOn)))
    && (!ordered.length || !offer.serviceIds || ordered.some(({ id }) => offer.serviceIds?.includes(id)));
  const estimatedPromo = promo && estimate && offer?.code === promo.code
    ? promoDiscounts(offer, estimate.payload.services.map((line) => ({ serviceId: line.service_id, cents: line.price_quoted_cents }))).total
    : promo?.saved ?? 0;

  function applyPromo(code: string) {
    const request = ++promoRequest.current;
    setPromoInput(code);
    setPromoMsg(null);
    startPromo(async () => {
      const result = await actions.previewPromo(salon, code, ordered.map((x) => x.id), date)
        .catch(() => ({ ok: false as const, error: "Couldn't check the code." }));
      if (request !== promoRequest.current) return;
      if (result.ok) setPromo({ code: result.code, label: result.label, saved: result.saved });
      else setPromoMsg(result.error);
    });
  }

  const addOnOnly = ordered.length > 0 && ordered.every((s) => s.isAddOn);
  const openDays = WEEKDAY_KEYS.map((k, i) => (business.hours[k] ? i : -1)).filter((i) => i >= 0);

  // Returning visitor with saved favorites: pre-select and show openings right away.
  useEffect(() => {
    if (demoActions) return;
    const fav = readFavorites();
    if (!fav) return;
    const ids = fav.serviceIds.filter((id) => byId.has(id));
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSavedFav(fav);
    if (ids.length) setPicked(ids);
    setCriteria({ weekdays: fav.weekdays.filter((d) => openDays.includes(d)), block: fav.block, start: { kind: "next" } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Calendar dots: how open each day is for these services and stylist.
  const countsKey = step === "when" ? JSON.stringify([ordered.map((s) => s.id), staffId]) : "";
  useEffect(() => {
    if (!countsKey) return;
    let live = true;
    const [ids, who] = JSON.parse(countsKey) as [string[], string];
    if (!ids.length) return;
    actions.dayCounts(salon, ids, who)
      .then((c) => live && setCounts(c))
      .catch(() => live && setCounts(null));
    return () => {
      live = false;
    };
  }, [actions, countsKey, salon]);

  // Search whenever services or criteria change.
  const searchKey = JSON.stringify([ordered.map((s) => s.id), criteria, staffId]);
  useEffect(() => {
    if (!ordered.length || addOnOnly) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setOpenings(null);
      return;
    }
    let live = true;
    startSearching(async () => {
      const r = await actions.findPublicOpenings(salon, ordered.map((s) => s.id), criteria, staffId);
      if (live) setOpenings(r.ok ? r.openings : []);
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchKey]);

  const pickOpening = (o: Opening) => {
    setDate(o.date);
    setTime(toHHMM(o.minutes));
    setTimes(null);
    setError(null);
    setPromo(null);
    setStep("details");
  };

  const openingsList = (list: Opening[], max = 24) => {
    const byDate = new Map<string, Opening[]>();
    for (const o of list.slice(0, max)) byDate.set(o.date, [...(byDate.get(o.date) ?? []), o]);
    return (
      <ul className="space-y-3">
        {[...byDate.entries()].map(([d, os]) => (
          <li key={d}>
            <p className="text-sm font-semibold">{formatDay(d, { weekday: "long", month: "short", day: "numeric" })}</p>
            <div className="mt-1 grid grid-cols-3 gap-2 sm:grid-cols-4">
              {os.map((o) => (
                <button key={o.minutes} onClick={() => pickOpening(o)} className="rounded-xl border border-line bg-surface py-2.5 text-sm font-semibold hover:border-accent">
                  {slotLabel(o.date, o.minutes)}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
    );
  };

  function toggle(id: string) {
    availabilityRequest.current++;
    setDate(null);
    setPromo(null);
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
    setTimes(null);
    setTime(null);
  }

  function pickDate(d: string, notice: string | null = null, retainTime = false, stylist = staffId) {
    setPromo(null);
    setDate(d);
    if (!retainTime) setTime(null);
    setTimes(null);
    setError(notice);
    const request = ++availabilityRequest.current;
    startLoading(async () => {
      const r = await actions.getTimes(salon, d, ordered.map((s) => s.id), stylist).catch(() => ({
        ok: false as const,
        error: "Couldn’t load open times. Choose a date to try again.",
      }));
      if (request !== availabilityRequest.current) return;
      if (r.ok) {
        setTimes(r.times);
        if (retainTime) setTime((current) => current && r.times.includes(current) ? current : null);
      } else {
        setTime(null);
        setError(r.error);
      }
    });
  }

  function changeStylist(stylist: string) {
    setStaffId(stylist);
    setCounts(null);
    if (date) pickDate(date, null, true, stylist);
    else {
      availabilityRequest.current++;
      setError(null);
    }
  }

  function pickFirstAvailable() {
    setError(null);
    const request = ++availabilityRequest.current;
    startLoading(async () => {
      const result = await actions.findPublicOpenings(salon, ordered.map((service) => service.id), { weekdays: [], block: "any", start: { kind: "next" } }, staffId).catch(() => ({
        ok: false as const,
        error: "Couldn’t find the first opening. Try again.",
      }));
      if (request !== availabilityRequest.current) return;
      if (result.ok && result.openings.length > 0) pickOpening(result.openings[0]);
      else setError(result.ok ? "No openings are available right now. Try the waitlist." : result.error);
    });
  }

  function goBack() {
    promoRequest.current++;
    setPromoMsg(null);
    setError(null);
    if (step === "details") {
      setWaiting(false);
      if (date && !times) pickDate(date, null, true);
      setStep("when");
    } else {
      availabilityRequest.current++;
      setStep("services");
    }
  }

  const shortPhone = f.phone.length > 0 && f.phone.replace(/\D/g, "").length < 10;
  const canContinue = !loading && !!time && !!times?.includes(time);
  const selectedStylistName = stylists.find((stylist) => stylist.id === staffId)?.name;
  const poweredBy = (
    <Link href="/" className="inline-flex min-h-8 items-center gap-1.5 text-xs text-muted hover:underline">
      <BrandMark className="h-3 w-auto dark:text-water" />
      Powered by Chairvana
    </Link>
  );

  function submit() {
    setError(null);
    startSaving(async () => {
      const fav: Favorites | null = remember ? cleanFavorites({ serviceIds: ordered.map((s) => s.id), weekdays: criteria.weekdays, block: criteria.block }) : null;
      const r = await actions.submitOnlineBooking({ salon, serviceIds: ordered.map((s) => s.id), staffId, date: date!, time: time!, ...f, agreed, textOk, quiet, promoCode: promo?.code, campaignChannel: campaign?.code === promo?.code ? campaign?.channel : undefined, ref: referral?.code, favorites: fav ?? undefined, zone: deviceZone() ?? undefined });
      if (r.ok) {
        if (!demoActions) writeFavorites(fav);
        setDone(r);
      }
      else {
        setError(r.error);
        if (/time was just taken/.test(r.error) && date) {
          setStep("when");
          pickDate(date, r.error);
        }
      }
    });
  }

  function joinWait() {
    setError(null);
    startSaving(async () => {
      const r = await actions.joinWaitlistOnline({ salon, serviceIds: ordered.map((s) => s.id), staffId, weekdays: criteria.weekdays, block: criteria.block, weeks: waitWeeks, ...f, textOk });
      if (r.ok) setJoined(r.summary);
      else setError(r.error);
    });
  }

  const showBookingHero = step !== "details" && !done && !joined;
  const header = (
    <header className={photo ? "mb-4 max-sm:mb-3" : "mb-4"}>
      {photo && showBookingHero && (
        <div className={`flex flex-col justify-end pb-4 ${step === "when" ? "min-h-[30svh]" : "min-h-[42svh]"} text-[#f5f0e7] [text-shadow:0_1px_14px_rgb(0_0_0/0.5)] sm:hidden`}>
          <h1 className="text-lg font-semibold wrap-anywhere">
            {business.name}
            <span className="booking-stroke mt-1 block h-[3px] w-9 rounded-full" aria-hidden="true" />
          </h1>
          <p className="mt-5 text-[2.6rem] leading-[1.02] font-extrabold tracking-tight">Book an<br />appointment</p>
          <span className="booking-stroke mt-3 block h-1 w-14 rounded-full" aria-hidden="true" />
        </div>
      )}
      <div className={photo && showBookingHero ? "max-sm:hidden" : undefined}>
      <h1 className="mb-3 text-xl font-bold tracking-tight wrap-anywhere">{business.name}</h1>
      {showBookingHero && <div className={`relative isolate flex overflow-hidden rounded-2xl bg-[#2c182d] px-5 py-5 text-[#f5f0e7] ${coverUrl ? "min-h-[clamp(12rem,68vw,16rem)] items-end sm:min-h-40" : ""}`}>
        {coverUrl && (
          <>
            <Image src={coverUrl} alt="" fill sizes="(min-width: 1024px) 960px, 100vw" unoptimized className="-z-20 object-cover object-center sm:object-[center_45%]" />
            <span className="absolute inset-0 -z-10 bg-linear-to-t from-[#201020]/95 via-[#201020]/35 to-transparent" aria-hidden="true" />
          </>
        )}
        <p className="min-w-0 max-w-64 text-2xl leading-tight font-extrabold tracking-tight sm:text-3xl">Book an appointment</p>
      </div>}
      </div>
      {referral && showBookingHero && (
        <p className="mt-3 rounded-2xl border border-accent/50 bg-accent/10 px-4 py-3 text-sm">
          <strong>{referral.from}</strong> sent you! New clients get <strong>{referral.reward}</strong> their first visit, taken off at checkout.
        </p>
      )}
    </header>
  );

  if (joined) {
    return (
      <main className="mx-auto max-w-lg px-4 py-8">
        {header}
        <section className="rounded-2xl border border-line bg-surface p-5" aria-labelledby="booking-result">
          <h2 id="booking-result" ref={resultHeading} tabIndex={-1} className="text-xl font-bold focus-visible:outline-2 focus-visible:outline-offset-2">You&rsquo;re on the waitlist</h2>
          <p className="mt-2">{joined}</p>
          <p className="mt-2 text-muted">When a matching time opens, we&rsquo;ll {textOk ? "text" : "email"} you a link to book it. The first person to book gets the time, so book quickly if it works for you.</p>
        </section>
      </main>
    );
  }

  if (done) {
    return (
      <main className="mx-auto max-w-lg px-4 py-8">
        {header}
        <section className="rounded-2xl border border-line bg-surface p-5" aria-labelledby="booking-result">
          {done.status === "booked" && (
            <svg viewBox="0 0 24 24" className="mb-2 size-10 rounded-full border border-line p-2" fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path className="check-stroke" d="M 5 12.5 C 7.5 15, 9 16.5, 10.5 17.5 C 13 13, 16 9, 19.5 6.5" />
            </svg>
          )}
          <h2 id="booking-result" ref={resultHeading} tabIndex={-1} className="text-xl font-bold focus-visible:outline-2 focus-visible:outline-offset-2">{done.status === "booked" ? "You’re all set. See you in the chair." : "Pending deposit"}</h2>
          <p className="mt-2">{done.when}</p>
          <p className="text-muted">{done.services.join(" + ")}</p>
          {done.calendar && <AddToCalendar event={done.calendar} className="mt-3" />}
          <dl className="mt-3 space-y-1 text-sm">
            <div className="flex justify-between gap-3"><dt>Estimated total</dt><dd>{money(done.total)}{done.priceMayVary ? "+" : ""}</dd></div>
            {(done.status === "pending" || (demoActions && done.deposit > 0)) && <div className="flex justify-between gap-3"><dt>{done.status === "pending" ? "Deposit due" : "Demo deposit paid"}</dt><dd>{money(done.deposit)}</dd></div>}
            {done.deposit > 0 && <div className="flex justify-between gap-3"><dt>Estimated balance after deposit</dt><dd>{money(done.total - done.deposit)}{done.priceMayVary ? "+" : ""}</dd></div>}
          </dl>
          {(done.promoSaved ?? 0) > 0 && <p className="text-sm">Promo code applied: you saved {money(done.promoSaved!)}.</p>}
          {done.status === "pending" && (
            <div className="mt-4 space-y-3">
              <p>
                {demoActions ? "Simulate payment to confirm this sample appointment." : <>Your time is held. Send a <strong>{money(done.deposit)}</strong> deposit to confirm. It counts toward your total.</>}
              </p>
              {demoActions ? (
                <button type="button" className="booking-continue min-h-11 rounded-xl px-4 py-2 font-semibold" onClick={() => setDone({ ...done, status: "booked" })}>
                  Simulate deposit payment
                </button>
              ) : done.payWith.length > 0 ? (
                <ul className="space-y-2">
                  {done.payWith.map((p) => (
                    <li key={p.label} className="rounded-xl border border-line p-3">
                      <p className="font-semibold">{p.label}</p>
                      <p className="text-sm">{p.instructions}</p>
                      {p.url && (
                        <a href={p.url} target="_blank" rel="noreferrer" className="booking-continue mt-2 inline-flex min-h-11 items-center rounded-xl px-4 py-2 text-sm font-semibold">
                          Open {p.label}
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted">{business.name} will text you how to send it.</p>
              )}
              {!demoActions && <p className="text-sm text-muted">Your booking is confirmed once the salon receives the deposit.</p>}
            </div>
          )}
        </section>
        {done.status === "booked" && shopHref && (
          <section className="mt-4 rounded-2xl border border-line bg-surface p-5">
            <h2 className="font-display text-xl">Take salon care home</h2>
            <p className="mt-1 text-sm text-muted">Browse salon products and reserve your picks for pickup.</p>
            <Link href={campaign && promo?.code === campaign.code ? shopHref.replace(/\?.*$/, "") + `?from=${campaignKey(campaign.code, campaign.channel)}` : shopHref} className="staff-control mt-3">Shop the salon</Link>
          </section>
        )}
      </main>
    );
  }

  return (
    <main className={`mx-auto max-w-5xl px-4 pt-5 lg:pb-8 ${photo ? "relative isolate max-sm:px-3 max-sm:pt-[max(1.25rem,env(safe-area-inset-top))]" : ""} ${step === "when" ? "pb-[calc(1rem+env(safe-area-inset-bottom))]" : "pb-[calc(8rem+env(safe-area-inset-bottom))]"}`}>
      {photo && showBookingHero && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[100svh] overflow-hidden bg-[#2c182d] sm:hidden">
          {coverUrl
            ? <Image src={coverUrl} alt="" fill sizes="100vw" unoptimized priority className="object-cover" style={{ objectPosition: `${coverFocus.x}% ${coverFocus.y}%` }} />
            : <BrandMark className="absolute -right-10 top-16 h-72 w-auto text-water opacity-15" />}
          <span className="absolute inset-0 bg-linear-to-b from-[#201020]/35 via-[#201020]/40 via-45% to-background" />
        </div>
      )}
      {header}
      <ol className={`mb-4 flex gap-1 text-xs sm:gap-2 sm:text-sm ${step === "when" || (photo && showBookingHero) ? "max-sm:sr-only" : ""}`} aria-label="Steps">
        {(["services", "when", "details"] as Step[]).map((s, i) => (
          <li key={s} className={`flex-1 rounded-full px-1 py-1.5 text-center ${step === s ? "bg-foreground font-semibold text-background" : "bg-surface text-muted"}`} aria-current={step === s ? "step" : undefined}>
            {i + 1}. {s === "services" ? "Services" : s === "when" ? "Day & time" : "Your details"}
          </li>
        ))}
      </ol>

      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start lg:gap-8">
      <div className={photo && showBookingHero ? "max-sm:rounded-[1.75rem] max-sm:border max-sm:border-line max-sm:bg-surface/95 max-sm:p-4 max-sm:shadow-2xl max-sm:backdrop-blur-md" : undefined}>
      <h2 ref={stepHeading} tabIndex={-1} className={`mb-3 text-xl font-bold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-2 ${step === "when" || (photo && showBookingHero) ? "max-sm:sr-only" : ""}`}>{step === "services" ? "Choose services" : step === "when" ? "Choose a time" : "Your details"}</h2>
      {error && <p ref={detailsError} tabIndex={step === "details" ? -1 : undefined} className="mb-4 rounded-xl bg-red-100 px-4 py-3 text-sm text-red-900 focus-visible:outline-2 focus-visible:outline-offset-2 dark:bg-red-950 dark:text-red-200" role="alert">{error}</p>}
      {offerMatches && offer && step !== "when" && (
        <section aria-labelledby="booking-offer" className="mb-4 rounded-2xl border border-accent/40 bg-surface p-4">
          <p className="text-xs font-semibold text-muted">{offer.newClientsOnly ? "First visit offer" : "Limited-time offer"}</p>
          <h3 id="booking-offer" className="mt-1 font-semibold">{promoLabel(offer)}{offer.serviceIds ? " eligible services" : " your appointment"}</h3>
          {offer.description && <p className="mt-1 text-sm">{offer.description}</p>}
          <p className="mt-1 text-sm text-muted">
            {offer.endsOn && <>Appointments through {formatDay(offer.endsOn, { month: "short", day: "numeric", year: "numeric" })} · </>}
            {offer.minSpendCents > 0 && <>Minimum {money(offer.minSpendCents)} · </>}
            Eligibility confirmed when you book.
          </p>
          {step === "details" && <button type="button" className="staff-control mt-2" disabled={checkingPromo} onClick={() => applyPromo(offer.code)}>
            {checkingPromo ? "Checking offer…" : "Apply offer"}
          </button>}
          {promoMsg && step === "details" && <p role="status" className="mt-2 text-sm">{promoMsg}</p>}
        </section>
      )}
      {step === "services" && savedFav && ordered.length > 0 && (
        <section className="mb-6 rounded-2xl border-2 border-accent bg-surface p-4" aria-live="polite">
          <h3 className="font-semibold">Openings that match your favorites</h3>
          <p className="text-sm text-muted">
            {ordered.map((s) => s.name).join(" + ")}
            {criteria.weekdays.length ? ` · ${criteria.weekdays.map((d) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d]).join(", ")}` : ""}
            {criteria.block !== "any" ? ` · ${typeof criteria.block === "string" ? criteria.block : "your times"}` : ""}
          </p>
          <div className="mt-3">
            {searching && <p className="text-sm text-muted">Finding openings…</p>}
            {!searching && openings && openings.length === 0 && <p className="text-sm text-muted">No openings match right now. Tap Next to search other days and times.</p>}
            {!searching && openings && openings.length > 0 && openingsList(openings, 8)}
          </div>
        </section>
      )}

      {step === "services" && photo && (
        <button type="button" aria-expanded={menuOpen} aria-controls={`${stylistId}-menu`} onClick={() => setMenuOpen(!menuOpen)}
          className="flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl border border-muted px-4 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 sm:hidden">
          <span className="min-w-0">
            <span className="block text-xs text-muted">{ordered.length > 1 ? `${ordered.length} services` : "Service"}</span>
            <span className="block font-semibold wrap-anywhere">{ordered.length ? ordered.map((x) => x.name).join(" + ") : "Choose a service"}</span>
            {estimate && <span className="block text-xs text-muted">{duration(estimate.plan.totalMinutes)} · {estimate.plan.priceMayVary ? "From " : "Est. "}{money(estimate.priced.total)}</span>}
          </span>
          <span aria-hidden="true" className={`shrink-0 transition-transform ${menuOpen ? "rotate-180" : ""}`}>⌄</span>
        </button>
      )}
      {step === "services" && (
        <section id={`${stylistId}-menu`} className={`space-y-5 ${photo ? `max-sm:mt-4 ${menuOpen ? "" : "max-sm:hidden"}` : ""}`}>
          {groups.map(([cat, list]) => (
            <div key={cat}>
              <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">{cat}</h3>
              <ul className="mt-2 space-y-2">
                {list.map((s) => {
                  const on = picked.includes(s.id);
                  const mins = s.active_min + s.processing_min + s.finish_min;
                  return (
                    <li key={s.id}>
                      <button
                        type="button"
                        aria-pressed={on}
                        onClick={() => toggle(s.id)}
                        className={`flex w-full items-start justify-between gap-3 rounded-xl border px-4 py-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 ${on ? "border-accent bg-accent/10 ring-2 ring-accent" : "border-line bg-surface"}`}
                      >
                        <span className="min-w-0 wrap-anywhere">
                          <span className="font-semibold">{s.name}</span>
                          {s.description && <span className="mt-0.5 block text-sm text-muted">{s.description}</span>}
                        </span>
                        <span className="shrink-0 text-right text-sm">
                          <span className="block font-semibold">{priceRange(s, stylists)}{s.price_type === "starting_at" ? "+" : ""}</span>
                          <span className="text-muted">{duration(mins)}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </section>
      )}

      {step === "when" && (
        <>
          <section className={`space-y-3 rounded-2xl border border-line bg-surface p-3 sm:p-4 ${photo ? "max-sm:border-0 max-sm:bg-transparent max-sm:p-0" : ""}`} aria-label="Booking selection">
            <div className="border-b border-line pb-3">
              {photo && (
                <button type="button" onClick={() => { setMenuOpen(true); goBack(); }} className="mb-1 text-xs font-semibold text-muted underline sm:hidden">Change services</button>
              )}
              <p className="break-words font-semibold">{ordered.map((service) => service.name).join(" + ")}</p>
              {estimate && <p className="mt-0.5 text-sm text-muted">{duration(estimate.plan.totalMinutes)} · {estimate.plan.priceMayVary ? "From " : "Est. "}{money(estimate.priced.total)}</p>}
              {selectedStylistName && <p className="mt-0.5 break-words text-sm text-muted">With {selectedStylistName}</p>}
            </div>
            <details ref={calendarPanel} open={!date}>
              <summary className="flex min-h-11 cursor-pointer flex-wrap items-center justify-between gap-x-2 rounded-xl border border-muted px-3 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2">
                <span>Select a date</span>
                <span>{date ? formatDay(date, { weekday: "short", month: "short", day: "numeric" }) : "Choose a day"} <span aria-hidden="true">⌄</span></span>
              </summary>
              <div className="mt-3">
                <MonthCalendar dates={dates} counts={counts} selected={date} onPick={(day) => {
                  pickDate(day);
                  if (calendarPanel.current) calendarPanel.current.open = false;
                  timeHeading.current?.focus();
                }} />
              </div>
            </details>
            <div>
              <h2 ref={timeHeading} tabIndex={-1} className="text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 sm:text-base">Select a time</h2>
              <p className="mb-2 text-xs text-muted">
                {away
                  ? <>Times are in your time zone, {zoneLabel(view, date ? at(date, 12 * 60) : new Date())}. The salon is on {zoneLabel(business.timezone, date ? at(date, 12 * 60) : new Date())}.</>
                  : <>{zoneLabel(business.timezone, date ? at(date, 12 * 60) : new Date())}, the salon’s local time</>}
              </p>
              <div role="status" className="text-sm text-muted">
                {loading && <p>Finding open times…</p>}
                {!loading && times?.length === 0 && <p>No open times that day. Try another day or join the waitlist under time preferences.</p>}
              </div>
              {!loading && !!times?.length && (
                <div className="flex flex-wrap gap-2">
                  {times.map((slot) => (
                    <button key={slot} type="button" aria-pressed={time === slot}
                      onClick={() => { setTime(slot); setPromo(null); setError(null); }}
                      className="booking-slot min-h-11 rounded-xl border border-muted px-3 py-2 text-sm font-semibold hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-2">
                      {date ? slotLabel(date, parseHHMM(slot), false) : slot}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 lg:hidden">
              <button type="button" onClick={goBack} className="min-h-11 rounded-xl px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2">Back</button>
              <button type="button" disabled={!canContinue} onClick={() => setStep("details")} className="booking-continue min-h-11 flex-auto rounded-xl px-3 py-2 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-40">
                Continue
              </button>
            </div>
            <details className="border-t border-line">
              <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 pt-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2">
                <span>{stylists.length > 1 ? "Stylist, time preferences and waitlist" : "Time preferences and waitlist"}</span>
                <span aria-hidden="true">⌄</span>
              </summary>
              <div className="mt-2 space-y-4">
                {stylists.length > 1 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold">
                    <label htmlFor={stylistId}>Stylist</label>
                    <select id={stylistId} value={staffId} className="min-h-11 max-w-full rounded-lg border border-muted bg-background px-2 text-sm" onChange={(event) => changeStylist(event.target.value)}>
                      <option value="any">Any stylist</option>
                      {stylists.filter((stylist) => !stylist.serviceIds || ordered.every((service) => stylist.serviceIds!.includes(service.id)))
                        .map((stylist) => <option key={stylist.id} value={stylist.id}>{stylist.name}</option>)}
                    </select>
                  </div>
                )}
                <button type="button" className="min-h-11 rounded-xl border border-muted px-4 py-2 text-sm font-semibold disabled:opacity-50" disabled={loading} onClick={pickFirstAvailable}>
                  First available
                </button>
                <SearchControls criteria={criteria} onChange={setCriteria} openDays={openDays} zone={tzAbbrev(new Date(), business.timezone)} />
                <div role="status" className="text-sm text-muted">
                  {searching && <p>Finding openings…</p>}
                  {!searching && openings?.length === 0 && <p>No openings match. Try more days or a wider time.</p>}
                </div>
                {!loading && !searching && !!openings?.length && openingsList(openings)}
                {ordered.length > 0 && !addOnOnly && (
                  <div className="rounded-xl border border-dashed border-line p-3 text-sm">
                    <p className="font-semibold">Nothing that works?</p>
                    <p className="text-muted">Join the waitlist. We&rsquo;ll text or email you when a time opens on the days and times picked above.</p>
                    <button
                      type="button"
                      onClick={() => {
                        availabilityRequest.current++;
                        setWaiting(true);
                        setError(null);
                        setStep("details");
                      }}
                      className="mt-2 min-h-11 rounded-lg border border-line px-3 py-2 font-semibold hover:bg-background"
                    >
                      Join the waitlist
                    </button>
                  </div>
                )}
              </div>
            </details>
          </section>
          <div className="mt-1 flex justify-center lg:hidden">{poweredBy}</div>
        </>
      )}

      {step === "details" && waiting && (
        <section className="mb-4 space-y-2 rounded-2xl border border-line bg-surface p-4 text-sm" aria-labelledby="waitlist-preferences">
          <h3 id="waitlist-preferences" className="font-bold">Waitlist preferences</h3>
          <p className="font-semibold wrap-anywhere">{ordered.map((s) => s.name).join(" + ")}</p>
          <p className="text-muted">
            {criteria.weekdays.length ? criteria.weekdays.map((d) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d]).join(", ") : "Any day"}
            {" · "}
            {criteria.block === "any" ? "any time" : typeof criteria.block === "string" ? `${criteria.block}s` : "your times"}
            {stylists.length > 1 ? ` · ${staffId === "any" ? "anyone" : `with ${stylists.find((x) => x.id === staffId)?.name ?? "your stylist"}`}` : ""}
          </p>
          <label className="flex items-center gap-2">
            For the next
            <select className="rounded-lg border border-line bg-surface px-2 py-1.5" value={waitWeeks} onChange={(e) => setWaitWeeks(Number(e.target.value))}>
              {[1, 2, 4, 6, 8].map((w) => <option key={w} value={w}>{w} week{w === 1 ? "" : "s"}</option>)}
            </select>
          </label>
          <p className="text-muted">We&rsquo;ll send at most one message a day, and only when there&rsquo;s a new opening. Tick &ldquo;Text me&rdquo; below or add your email so we can reach you.</p>
        </section>
      )}

      {step === "details" && ((date && time) || waiting) && (
        <section className="space-y-4">
          {!waiting && date && time && (
          <section className="rounded-2xl border border-line bg-surface p-4 text-sm" aria-labelledby="appointment-review">
            <h3 id="appointment-review" className="mb-1 font-bold">Appointment summary</h3>
            <p className="font-semibold">{formatDay(wallParts(at(date, parseHHMM(time)), view).date, { weekday: "long", month: "long", day: "numeric" })} at {formatTime(at(date, parseHHMM(time)), view)}</p>
            {away && <p className="text-muted">That&rsquo;s {formatTime(at(date, parseHHMM(time)), business.timezone)} at the salon.</p>}
            <p className="text-muted">{ordered.map((s) => s.name).join(" + ")}</p>
            <p className="mt-2 text-muted">A deposit may be required and counts toward your total. Cancel at least {business.policy.lateCancelWindowHours} hours ahead to stay outside the salon’s late-cancellation window.</p>
          </section>
          )}
          <fieldset className="rounded-2xl border border-line bg-surface p-4">
            <legend className="px-1 font-bold">Contact information</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="min-w-0 text-sm font-semibold">First name
                <input className={`${input} mt-1`} autoComplete="given-name" value={f.firstName} onChange={(e) => setF({ ...f, firstName: e.target.value })} />
              </label>
              <label className="min-w-0 text-sm font-semibold">Last name
                <input className={`${input} mt-1`} autoComplete="family-name" value={f.lastName} onChange={(e) => setF({ ...f, lastName: e.target.value })} />
              </label>
              <label className="min-w-0 text-sm font-semibold">Mobile number
                <input className={`${input} mt-1`} type="tel" autoComplete="tel" aria-invalid={shortPhone || undefined} aria-describedby={shortPhone ? "booking-phone-hint" : undefined} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
              </label>
              <label className="min-w-0 text-sm font-semibold">Email (optional)
                <input className={`${input} mt-1`} type="email" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
              </label>
            </div>
            {shortPhone && <p id="booking-phone-hint" className="mt-2 text-sm text-muted">Enter at least 10 digits for your mobile number.</p>}
            {waiting && !textOk && !f.email.trim() && <p className="mt-2 text-sm text-muted">Add your email or choose text updates below to receive openings.</p>}
          </fieldset>
          <label className="flex items-start gap-3 rounded-xl border border-line bg-surface p-4">
            <input type="checkbox" checked={textOk} onChange={(e) => setTextOk(e.target.checked)} className="mt-1 size-5 accent-[var(--accent)]" />
            <span className="text-sm">
              <span className="font-semibold">Text me about my appointments</span>
              <span className="block text-muted">
                Confirmations, reminders and changes from {business.name}, sent through Chairvana. Message frequency varies. Msg &amp; data rates may apply. Reply STOP to opt out, HELP for help. Not required to book.{" "}
                <a href="/texting" target="_blank" className="underline">Texting terms</a> · <a href="/privacy" target="_blank" className="underline">Privacy</a>
              </span>
            </span>
          </label>
          {!waiting && <label className="flex items-start gap-3 rounded-xl border border-line bg-surface p-4">
            <input type="checkbox" checked={quiet} onChange={(e) => setQuiet(e.target.checked)} className="mt-1 size-5 accent-[var(--accent)]" />
            <span className="text-sm">
              <span className="font-semibold">Quiet visit</span>
              <span className="block text-muted">I&rsquo;d like to relax with less conversation this time. Your stylist will see this privately.</span>
            </span>
          </label>}
          <textarea className={input} rows={2} placeholder="Anything we should know? (optional)" aria-label="Notes" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
          {/* Honeypot for bots: hidden from people and screen readers. */}
          <input tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 opacity-0" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} name="website" />
          {!waiting && (
          <>
          <div className="rounded-xl border border-line bg-surface p-4">
            {promo ? (
              <p className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>
                  Code <strong className="font-mono">{promo.code}</strong>: {promo.label}. Estimated savings <strong>{money(estimatedPromo)}</strong>. Final eligibility and price are checked at booking.
                </span>
                <button type="button" className="underline" onClick={() => setPromo(null)}>Remove</button>
              </p>
            ) : (
              <details>
                <summary className="cursor-pointer text-sm font-semibold">Have a promo code?</summary>
                <div className="mt-2 flex gap-2">
                  <input className={`${input} font-mono uppercase`} value={promoInput} onChange={(e) => setPromoInput(e.target.value)} placeholder="CODE" aria-label="Promo code" autoCapitalize="characters" />
                  <button
                    type="button"
                    disabled={checkingPromo || promoInput.trim().length < 3}
                    onClick={() => applyPromo(promoInput)}
                    className="shrink-0 rounded-xl border border-line px-4 font-semibold disabled:opacity-40"
                  >
                    Apply
                  </button>
                </div>
                {promoMsg && !offerMatches && <p role="alert" className="mt-1 text-sm text-red-700 dark:text-red-300">{promoMsg}</p>}
              </details>
            )}
          </div>
          <div className="rounded-xl border border-line bg-surface p-4">
            <h3 className="font-semibold">Booking policy</h3>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
              {policyLines.map((l) => <li key={l}>{l}</li>)}
            </ul>
            <label className="mt-3 flex items-start gap-3">
              <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-1 size-5 accent-[var(--accent)]" />
              <span className="text-sm font-semibold">I agree to the booking policy</span>
            </label>
          </div>
          {!demoActions && <div className="rounded-xl border border-line bg-surface p-4">
            <label className="flex items-start gap-3">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="mt-1 size-5 accent-[var(--accent)]" />
              <span className="text-sm">
                <span className="font-semibold">Remember my favorites</span>
                <span className="block text-muted">Next time, see openings for these services{criteria.weekdays.length || criteria.block !== "any" ? " on your favorite days and times" : ""} as soon as you open this page.</span>
              </span>
            </label>
          </div>}
          </>
          )}
        </section>
      )}

      </div>

      {/* Keep the booking estimate and actions visible when changing steps. */}
      <div className={`booking-action-bar fixed inset-x-0 bottom-0 z-10 border-t border-line bg-surface/95 backdrop-blur lg:sticky lg:top-4 lg:rounded-2xl lg:border ${step === "when" ? "hidden lg:block" : ""}`}>
        <div className="mx-auto flex max-w-lg items-center justify-between gap-3 px-4 pt-3 pb-2 lg:flex-col lg:items-stretch lg:pb-3">
          <div className="min-w-0 text-sm">
            {estimate ? (
              <>
                <p className="font-semibold">Est. {money(Math.max(0, estimate.priced.total - (promo && step === "details" ? estimatedPromo : 0)))}{estimate.plan.priceMayVary ? "+" : ""} · {duration(estimate.plan.totalMinutes)}</p>
                <p className="truncate text-muted">{ordered.length} service{ordered.length === 1 ? "" : "s"}{estimate.priced.totalDiscount ? ` · ${money(estimate.priced.totalDiscount)} package savings` : ""}</p>
                {estimate.depositCents > 0 && <p className="text-xs text-muted">Estimated deposit {money(estimate.depositCents)}{promo ? " before offer" : ""}</p>}
              </>
            ) : (
              <p className="text-muted">Pick one or more services</p>
            )}
          </div>
          <div className="flex shrink-0 gap-2">
            {step !== "services" && (
              <button className="rounded-xl px-3 py-3" onClick={goBack}>Back</button>
            )}
            {step === "services" && (
              <button disabled={!ordered.length || addOnOnly} onClick={() => {
                setStep("when");
                if (date && !times) pickDate(date, null, true);
                else if (!date && dates[0]) pickDate(dates[0]);
              }} className="booking-continue min-h-11 rounded-xl px-4 py-3 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-40">
                Next
              </button>
            )}
            {step === "when" && (
              <button disabled={!canContinue} onClick={() => setStep("details")} className="booking-continue min-h-11 rounded-xl px-5 py-3 font-semibold disabled:opacity-40">
                Continue
              </button>
            )}
            {step === "details" && waiting && (
              <button
                disabled={saving || !f.firstName.trim() || !f.lastName.trim() || f.phone.replace(/\D/g, "").length < 10 || (!textOk && !f.email.trim())}
                onClick={joinWait}
                className="booking-continue min-h-11 rounded-xl px-4 py-3 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-40"
              >
                {saving ? "Joining…" : "Join waitlist"}
              </button>
            )}
            {step === "details" && !waiting && (
              <button
                disabled={saving || !agreed || !f.firstName.trim() || !f.lastName.trim() || f.phone.replace(/\D/g, "").length < 10}
                onClick={(e) => {
                  waterRipple(e.currentTarget, e);
                  submit();
                }}
                className="booking-continue relative min-h-11 overflow-hidden rounded-xl px-4 py-3 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-40"
              >
                {saving ? "Booking…" : "Book"}
              </button>
            )}
          </div>
        </div>
        <div className="flex justify-center border-t border-line pb-[env(safe-area-inset-bottom)] lg:hidden">
          {poweredBy}
        </div>
        {addOnOnly && <p className="pb-2 text-center text-xs text-muted">Add a main service to book a travel fee.</p>}
      </div>
      </div>
    </main>
  );
}

