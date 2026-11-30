"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import SearchControls from "@/components/SearchControls";
import { waterRipple } from "@/components/ripple";
import { cleanFavorites, type Favorites, type Opening, type SearchCriteria } from "@/lib/booking/search";
import type { Hours } from "@/lib/booking/availability";
import { buildBooking, toBookable } from "@/lib/booking/build";
import type { PublicService } from "@/lib/data/public-booking";
import { duration, money } from "@/lib/format";
import type { PolicySettings } from "@/lib/policy/types";
import type { BundleRule } from "@/lib/pricing/discounts";
import { suggestOrder } from "@/lib/schedule/plan";
import { formatDay, formatMinutes, formatSlot, parseHHMM, toHHMM, tzAbbrev, WEEKDAY_KEYS, zonedToUtc, zoneLabel } from "@/lib/time/zone";
import { NEW_CLIENT_STATE } from "@/lib/ui/standing";
import { asDoneBy, type OwnPrices } from "@/lib/staff/stylists";
import MonthCalendar from "./MonthCalendar";
import { dayCounts, findPublicOpenings, getTimes, joinWaitlistOnline, previewPromo, submitOnlineBooking, type OnlineBookingResult } from "./actions";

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
  salon, business, services, dates, policyLines, initialPicked = [], prefill, stylists = [], initialStaff = null, initialSlot = null, referral = null, demoActions }: {
  demoActions?: BookingActions;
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
  const actions = demoActions ?? bookingActions;
  const [staffId, setStaffId] = useState<string>(initialStaff ?? "any");
  const [step, setStep] = useState<Step>(initialSlot && initialPicked.length ? "details" : "services");
  const [picked, setPicked] = useState<string[]>(() => initialPicked.filter((id) => services.some((s) => s.id === id)));
  const [date, setDate] = useState<string | null>(initialSlot && initialPicked.length ? initialSlot.date : null);
  const [times, setTimes] = useState<string[] | null>(null);
  const [time, setTime] = useState<string | null>(initialSlot && initialPicked.length ? initialSlot.time : null);
  const [f, setF] = useState({ firstName: prefill?.firstName ?? "", lastName: prefill?.lastName ?? "", phone: prefill?.phone ?? "", email: prefill?.email ?? "", notes: "", website: "" });
  const [agreed, setAgreed] = useState(false);
  const [textOk, setTextOk] = useState(false);
  const [quiet, setQuiet] = useState(false);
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
  const [loading, startLoading] = useTransition();
  const [saving, startSaving] = useTransition();
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const previousStep = useRef(step);
  useEffect(() => {
    if (previousStep.current === step) return;
    previousStep.current = step;
    stepHeading.current?.focus();
  }, [step]);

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
    startSearching(async () => {
      const r = await actions.findPublicOpenings(salon, ordered.map((s) => s.id), criteria, staffId);
      setOpenings(r.ok ? r.openings : []);
    });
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
                  {formatSlot(o.date, o.minutes, business.timezone)}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
    );
  };

  function toggle(id: string) {
    setPromo(null);
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
    setTimes(null);
    setTime(null);
  }

  function pickDate(d: string, notice: string | null = null) {
    setPromo(null);
    setDate(d);
    setTime(null);
    setTimes(null);
    setError(notice);
    startLoading(async () => {
      const r = await actions.getTimes(salon, d, ordered.map((s) => s.id), staffId);
      if (r.ok) setTimes(r.times);
      else setError(r.error);
    });
  }

  function submit() {
    setError(null);
    startSaving(async () => {
      const fav: Favorites | null = remember ? cleanFavorites({ serviceIds: ordered.map((s) => s.id), weekdays: criteria.weekdays, block: criteria.block }) : null;
      const r = await actions.submitOnlineBooking({ salon, serviceIds: ordered.map((s) => s.id), staffId, date: date!, time: time!, ...f, agreed, textOk, quiet, promoCode: promo?.code, ref: referral?.code, favorites: fav ?? undefined });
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

  const header = (
    <header className="mb-5">
      <p className="text-sm text-muted">Book online</p>
      <h1 className="font-display text-3xl">{business.name}</h1>
      {referral && (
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
        <section className="rounded-2xl border border-line bg-surface p-5" role="status">
          <h2 className="text-xl font-bold">You&rsquo;re on the waitlist</h2>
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
        <section className="rounded-2xl border border-line bg-surface p-5" role="status">
          {done.status === "booked" && (
            <svg viewBox="0 0 24 24" className="mb-2 size-10 rounded-full border border-line p-2" fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path className="check-stroke" d="M 5 12.5 C 7.5 15, 9 16.5, 10.5 17.5 C 13 13, 16 9, 19.5 6.5" />
            </svg>
          )}
          <h2 className="text-xl font-bold">{done.status === "booked" ? "You’re all set. See you in the chair." : "Pending deposit"}</h2>
          <p className="mt-2">{done.when}</p>
          <p className="text-muted">{done.services.join(" + ")}</p>
          <dl className="mt-3 space-y-1 text-sm">
            <div className="flex justify-between gap-3"><dt>Estimated total</dt><dd>{money(done.total)}{done.priceMayVary ? "+" : ""}</dd></div>
            <div className="flex justify-between gap-3"><dt>{demoActions && done.status === "booked" && done.deposit > 0 ? "Demo deposit paid" : "Deposit due"}</dt><dd>{money(done.deposit)}</dd></div>
            <div className="flex justify-between gap-3"><dt>Estimated balance after deposit</dt><dd>{money(done.total - done.deposit)}{done.priceMayVary ? "+" : ""}</dd></div>
          </dl>
          {(done.promoSaved ?? 0) > 0 && <p className="text-sm">Promo code applied: you saved {money(done.promoSaved!)}.</p>}
          {done.status === "pending" && (
            <div className="mt-4 space-y-3">
              <p>
                {demoActions ? "Simulate payment to confirm this sample appointment." : <>Your time is held. Send a <strong>{money(done.deposit)}</strong> deposit to confirm. It counts toward your total.</>}
              </p>
              {demoActions ? (
                <button type="button" className="rounded-lg bg-accent px-4 py-2 font-semibold text-on-accent" onClick={() => setDone({ ...done, status: "booked" })}>
                  Simulate deposit payment
                </button>
              ) : done.payWith.length > 0 ? (
                <ul className="space-y-2">
                  {done.payWith.map((p) => (
                    <li key={p.label} className="rounded-xl border border-line p-3">
                      <p className="font-semibold">{p.label}</p>
                      <p className="text-sm">{p.instructions}</p>
                      {p.url && (
                        <a href={p.url} target="_blank" rel="noreferrer" className="mt-2 inline-block rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent">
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
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-5xl px-4 pb-32 pt-8 lg:pb-8">
      {header}
      <ol className="mb-5 flex gap-2 text-sm" aria-label="Steps">
        {(["services", "when", "details"] as Step[]).map((s, i) => (
          <li key={s} className={`flex-1 rounded-full py-1 text-center ${step === s ? "bg-foreground font-semibold text-background" : "bg-surface text-muted"}`} aria-current={step === s ? "step" : undefined}>
            {i + 1}. {s === "services" ? "Services" : s === "when" ? "Day & time" : "Your details"}
          </li>
        ))}
      </ol>

      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start lg:gap-8">
      <div>
      <h2 ref={stepHeading} tabIndex={-1} className="mb-3 text-lg font-bold focus-visible:outline-2 focus-visible:outline-offset-2">{step === "services" ? "Choose services" : step === "when" ? "Choose a day and time" : "Your details"}</h2>
      {error && <p className="mb-4 rounded-xl bg-red-100 px-4 py-3 text-sm text-red-900 dark:bg-red-950 dark:text-red-200" role="alert">{error}</p>}
      {step === "services" && savedFav && ordered.length > 0 && (
        <section className="mb-6 rounded-2xl border-2 border-accent bg-surface p-4" aria-live="polite">
          <h2 className="font-semibold">Openings that match your favorites</h2>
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

      {step === "services" && (
        <section className="space-y-5">
          {groups.map(([cat, list]) => (
            <div key={cat}>
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">{cat}</h2>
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
                        className={`flex w-full items-start justify-between gap-3 rounded-xl border px-4 py-3 text-left ${on ? "border-accent bg-accent/10 ring-2 ring-accent" : "border-line bg-surface"}`}
                      >
                        <span>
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

      {step === "when" && stylists.length > 1 && (
        <section className="mb-4">
          <h2 className="font-semibold">With</h2>
          <div className="-mx-1 mt-2 flex gap-3 overflow-x-auto px-1 pb-1" role="radiogroup" aria-label="Stylist">
            {[{ id: "any", name: "Any stylist", title: null, serviceIds: null }, ...stylists]
              .filter((s) => s.id === "any" || !s.serviceIds || ordered.every((o) => s.serviceIds!.includes(o.id)))
              .map((s) => {
                const on = staffId === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => {
                      setStaffId(s.id);
                      setPromo(null);
                      setDate(null);
                      setTime(null);
                      setTimes(null);
                      setCounts(null);
                    }}
                    className="flex w-20 shrink-0 flex-col items-center gap-1 text-center text-xs"
                  >
                    <span className={`flex size-14 items-center justify-center rounded-full border-2 text-lg font-semibold ${on ? "border-foreground bg-foreground text-background" : "border-line bg-surface"}`}>
                      {s.id === "any" ? (
                        <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><circle cx="9" cy="9" r="3.2" /><circle cx="16" cy="10" r="2.6" /><path d="M3.5 19c.7-3 2.8-4.6 5.5-4.6s4.8 1.6 5.5 4.6M14.5 14.6c2.6-.4 5 .9 5.8 4.2" /></svg>
                      ) : (
                        s.name.split(" ").map((w) => w[0]).slice(0, 2).join("")
                      )}
                    </span>
                    <span className={on ? "font-semibold" : "text-muted"}>{s.name.split(" ")[0]}</span>
                  </button>
                );
              })}
          </div>
        </section>
      )}

      {step === "when" && (
        <button
          type="button"
          className="mb-3 rounded-xl border border-muted px-4 py-2 font-semibold disabled:opacity-50"
          disabled={loading}
          onClick={() => startLoading(async () => {
            setError(null);
            const result = await actions.findPublicOpenings(salon, ordered.map((service) => service.id), { weekdays: [], block: "any", start: { kind: "next" } }, staffId);
            if (result.ok && result.openings.length > 0) pickOpening(result.openings[0]);
            else setError(result.ok ? "No openings are available right now. Try the waitlist." : result.error);
          })}
        >
          First available
        </button>
      )}
      {step === "when" && (
        <details className="mb-4 rounded-2xl border border-line bg-surface p-4" open={!!savedFav || (!searching && openings?.length === 0)}>
          <summary className="cursor-pointer font-semibold">Prefer certain days or times? Let us find one</summary>
          <section className="mt-3 space-y-4" aria-live="polite">
          <SearchControls criteria={criteria} onChange={setCriteria} openDays={openDays} zone={tzAbbrev(new Date(), business.timezone)} />
          <div>
            {searching && <p className="text-sm text-muted">Finding openings…</p>}
            {!searching && openings && openings.length === 0 && <p className="text-sm text-muted">No openings match. Try more days or a wider time.</p>}
            {!searching && openings && openings.length > 0 && openingsList(openings)}
          </div>
          {ordered.length > 0 && !addOnOnly && (
            <div className="rounded-xl border border-dashed border-line p-3 text-sm">
              <p className="font-semibold">Nothing that works?</p>
              <p className="text-muted">Join the waitlist. We&rsquo;ll text or email you when a time opens on the days and times picked above.</p>
              <button
                onClick={() => {
                  setWaiting(true);
                  setError(null);
                  setStep("details");
                }}
                className="mt-2 rounded-lg border border-line px-3 py-2 font-semibold hover:bg-background"
              >
                Join the waitlist
              </button>
            </div>
          )}
          </section>
        </details>
      )}

      {step === "when" && (
        <section className="space-y-4">
          <div className="rounded-2xl border border-line bg-surface p-4">
            <h2 className="font-semibold">Select date &amp; time</h2>
            <p className="text-sm text-muted">All times are {zoneLabel(business.timezone, date ? zonedToUtc(date, 12 * 60, business.timezone) : new Date())}, the salon&rsquo;s local time.</p>
            <div className="mt-3">
              <MonthCalendar dates={dates} counts={counts} selected={date} onPick={pickDate} />
            </div>
          </div>
          {date && (
            <div>
              <h2 className="font-semibold">{formatDay(date, { weekday: "long", month: "long", day: "numeric" })}</h2>
              {loading && <p className="mt-2 text-muted">Finding open times…</p>}
              {!loading && times && times.length === 0 && <p className="mt-2 text-muted">No open times that day. Try another day.</p>}
              {!loading && times && times.length > 0 && (
                <div className="mt-2 space-y-3">
                  {(
                    [
                      ["Morning", 0, 720],
                      ["Afternoon", 720, 1020],
                      ["Evening", 1020, 1440],
                    ] as const
                  ).map(([label, lo, hi]) => {
                    const list = times.filter((t) => parseHHMM(t) >= lo && parseHHMM(t) < hi);
                    if (!list.length) return null;
                    return (
                      <div key={label}>
                        <p className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
                        <div className="mt-1.5 flex flex-wrap gap-2">
                          {list.map((t) => (
                            <button
                              key={t}
                              type="button"
                              onClick={() => { setTime(t); setPromo(null); }}
                              aria-pressed={time === t}
                              className={`rounded-full border px-4 py-2 font-mono text-sm ${time === t ? "border-foreground bg-foreground text-background" : "border-line bg-surface hover:border-foreground"}`}
                            >
                              {formatMinutes(parseHHMM(t))}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {step === "details" && waiting && (
        <section className="mb-4 space-y-2 rounded-xl bg-surface p-4 text-sm">
          <p className="font-semibold">Waitlist: {ordered.map((s) => s.name).join(" + ")}</p>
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
          <div className="rounded-xl bg-surface p-4 text-sm">
            <p className="font-semibold">{formatDay(date, { weekday: "long", month: "long", day: "numeric" })} at {formatSlot(date, parseHHMM(time), business.timezone)}</p>
            <p className="text-muted">{ordered.map((s) => s.name).join(" + ")}</p>
            <p className="mt-2 text-muted">A deposit may be required and counts toward your total. Cancel at least {business.policy.lateCancelWindowHours} hours ahead to stay outside the salon’s late-cancellation window.</p>
          </div>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            <input className={input} placeholder="First name" aria-label="First name" autoComplete="given-name" value={f.firstName} onChange={(e) => setF({ ...f, firstName: e.target.value })} />
            <input className={input} placeholder="Last name" aria-label="Last name" autoComplete="family-name" value={f.lastName} onChange={(e) => setF({ ...f, lastName: e.target.value })} />
            <input className={input} placeholder="Mobile number" aria-label="Mobile number" type="tel" autoComplete="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
            <input className={input} placeholder="Email (optional)" aria-label="Email" type="email" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          </div>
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
          <label className="flex items-start gap-3 rounded-xl border border-line bg-surface p-4">
            <input type="checkbox" checked={quiet} onChange={(e) => setQuiet(e.target.checked)} className="mt-1 size-5 accent-[var(--accent)]" />
            <span className="text-sm">
              <span className="font-semibold">☾ Quiet visit</span>
              <span className="block text-muted">I&rsquo;d like to relax with less conversation this time. Your stylist will see this privately.</span>
            </span>
          </label>
          <textarea className={input} rows={2} placeholder="Anything we should know? (optional)" aria-label="Notes" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
          {/* Honeypot for bots: hidden from people and screen readers. */}
          <input tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 opacity-0" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} name="website" />
          {!waiting && (
          <>
          <div className="rounded-xl border border-line bg-surface p-4">
            {promo ? (
              <p className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>
                  Code <strong className="font-mono">{promo.code}</strong>: {promo.label}. You save <strong>{money(promo.saved)}</strong>.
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
                    onClick={() =>
                      startPromo(async () => {
                        setPromoMsg(null);
                        const r = await actions.previewPromo(salon, promoInput, ordered.map((x) => x.id), date).catch(() => ({ ok: false as const, error: "Couldn't check the code." }));
                        if (r.ok) setPromo({ code: r.code, label: r.label, saved: r.saved });
                        else setPromoMsg(r.error);
                      })
                    }
                    className="shrink-0 rounded-xl border border-line px-4 font-semibold disabled:opacity-40"
                  >
                    Apply
                  </button>
                </div>
                {promoMsg && <p role="alert" className="mt-1 text-sm text-red-700 dark:text-red-300">{promoMsg}</p>}
              </details>
            )}
          </div>
          <div className="rounded-xl border border-line bg-surface p-4">
            <h2 className="font-semibold">Booking policy</h2>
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
      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-surface/95 backdrop-blur lg:sticky lg:top-4 lg:rounded-2xl lg:border">
        <div className="mx-auto flex max-w-lg items-center justify-between gap-3 px-4 py-3 lg:flex-col lg:items-stretch">
          <div className="min-w-0 text-sm">
            {estimate ? (
              <>
                <p className="font-semibold">Est. {money(Math.max(0, estimate.priced.total - (promo && step === "details" ? promo.saved : 0)))}{estimate.plan.priceMayVary ? "+" : ""} · {duration(estimate.plan.totalMinutes)}</p>
                <p className="truncate text-muted">{ordered.length} service{ordered.length === 1 ? "" : "s"}{estimate.priced.totalDiscount ? ` · ${money(estimate.priced.totalDiscount)} package savings` : ""}</p>
              </>
            ) : (
              <p className="text-muted">Pick one or more services</p>
            )}
          </div>
          <div className="flex shrink-0 gap-2">
            {step !== "services" && (
              <button className="rounded-xl px-3 py-3" onClick={() => {
                  if (step === "details") setWaiting(false);
                  setStep(step === "details" ? "when" : "services");
                }}>Back</button>
            )}
            {step === "services" && (
              <button disabled={!ordered.length || addOnOnly} onClick={() => setStep("when")} className="rounded-xl bg-accent px-5 py-3 font-semibold text-on-accent disabled:opacity-40">
                Next
              </button>
            )}
            {step === "when" && (
              <button disabled={!time} onClick={() => setStep("details")} className="rounded-xl bg-accent px-5 py-3 font-semibold text-on-accent disabled:opacity-40">
                Next
              </button>
            )}
            {step === "details" && waiting && (
              <button
                disabled={saving || !f.firstName.trim() || !f.lastName.trim() || f.phone.replace(/\D/g, "").length < 10 || (!textOk && !f.email.trim())}
                onClick={joinWait}
                className="rounded-xl bg-accent px-5 py-3 font-semibold text-on-accent disabled:opacity-40"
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
                className="relative overflow-hidden rounded-xl bg-accent px-5 py-3 font-semibold text-on-accent disabled:opacity-40"
              >
                {saving ? "Booking…" : "Book"}
              </button>
            )}
          </div>
        </div>
        {addOnOnly && <p className="pb-2 text-center text-xs text-muted">Add a main service to book a travel fee.</p>}
      </div>
      </div>
    </main>
  );
}

