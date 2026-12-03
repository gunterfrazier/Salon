"use client";

/* eslint-disable @next/next/no-img-element -- salon photos and designs */
import { BrandMark } from "../Brand";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import QRCode from "@/components/QRCode";
import { money } from "@/lib/format";
import type { ScreenData } from "@/lib/screens/data";
import { jumpControl, NO_CONTROL, pauseControl, playControl, playPosition, type Control } from "@/lib/screens/playback";
import { DEFAULT_STAGE, SLIDES, type ScreenSettings, type SidePanel, type Slide } from "@/lib/screens/slides";
import { themeFontVars } from "@/lib/screens/fonts";
import { backgroundCss, cleanLook, themeByKey, themeVars } from "@/lib/screens/themes";
import { formatClock, formatDay, tzAbbrev, zonedToUtc, type DateStr } from "@/lib/time/zone";
import { useViewerZone } from "@/lib/time/viewer";
import ClientCard, { type ClientCardApi } from "./ClientCard";
import ColorWheel from "./ColorWheel";
import { SalonLogo } from "@/components/SalonLogo";

/** Clock time in `zone` (the TV's own); the zone is shown once per screen (header clock or slide subtitle). */
const time = (iso: string, zone: string) => formatClock(new Date(iso), zone);

/** The TV's own zone for showing times (days and bookings stay in the salon's zone), and its abbreviation today. */
function useTvZone(data: ScreenData) {
  const view = useViewerZone(data.salon.tz);
  return { view, abbr: tzAbbrev(zonedToUtc(data.salon.today, 12 * 60, data.salon.tz), view) };
}
const hm = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}` : `${m}m`);

/**
 * What the device playing this screen can do, and where the playlist is:
 * touch input, how many day columns fit, and the current slide's time.
 * Previews in the app (no provider) behave like a touch screen.
 */
type Fit = { touch: boolean; cols: number; elapsed: number; lap: number };
const FitContext = createContext<Fit>({ touch: true, cols: 2, elapsed: 0, lap: 0 });

/** True on devices with a touch screen, false on TVs and other screens without one; null until checked. */
function useHasTouch(): boolean | null {
  const [touch, setTouch] = useState<boolean | null>(null);
  useEffect(() => {
    const coarse = window.matchMedia("(any-pointer: coarse)");
    const check = () => setTouch(coarse.matches || navigator.maxTouchPoints > 0);
    const first = setTimeout(check, 0);
    // A real touch settles it, whatever the device reported.
    const onPointer = (e: PointerEvent) => e.pointerType === "touch" && setTouch(true);
    coarse.addEventListener("change", check);
    window.addEventListener("pointerdown", onPointer);
    return () => {
      clearTimeout(first);
      coarse.removeEventListener("change", check);
      window.removeEventListener("pointerdown", onPointer);
    };
  }, []);
  return touch;
}

/** The element's laid-out size (before any turn for a sideways TV), kept up to date. */
function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

/** A paired TV: checks in every 2 minutes, and can be unpaired from the corner lock (with the exit PIN). */
export interface DeviceApi {
  hasPin: boolean;
  unpair: (pin: string) => Promise<{ ok: true } | { ok: false; error: string }>;
}

/** Keeping in step with other TVs and the phone remote. */
export interface SyncInfo {
  screenId: string;
  /** When the playlist last changed (a newer one reloads the screen). */
  rev: string;
  control: Control;
  /** Server clock when the page was made (ms). */
  serverNow: number;
}

/**
 * Full-screen player. Which slide shows comes from the clock, so every TV on
 * the same screen shows the same slide; the remote's next/back/pause apply to
 * all of them. Data refreshes every minute.
 */
export default function ScreenPlayer({ name, slides, settings, data, clientCard, device, sync, off = false }: { name: string; slides: Slide[]; settings: ScreenSettings; data: ScreenData; clientCard?: ClientCardApi; device?: DeviceApi; sync?: SyncInfo; off?: boolean }) {
  const router = useRouter();
  const hasTouch = useHasTouch();
  const [rootRef, size] = useSize<HTMLDivElement>();
  const [now, setNow] = useState<Date | null>(null);
  const [offset, setOffset] = useState(0);
  const offsetRef = useRef(0);
  useEffect(() => {
    offsetRef.current = offset;
  }, [offset]);
  const [control, setControl] = useState<Control>(sync?.control ?? NO_CONTROL);
  const [failedMedia, setFailedMedia] = useState<Set<string>>(() => new Set());
  const mediaFailed = (url: string) => setFailedMedia((current) => current.has(url) ? current : new Set([...current, url]));
  const failureCount = useMemo(() => mediaUrls(data).filter((url) => failedMedia.has(url)).length, [data, failedMedia]);
  // While someone is using a slide (client lookup, an open day), the playlist
  // holds still from the moment they started, then carries on from there.
  const [busyAt, setBusyAt] = useState<number | null>(null);
  const busyRef = useRef<number | null>(null);
  const setBusy = useCallback((b: boolean) => {
    const at = Date.now() + offsetRef.current;
    if (b && busyRef.current === null) {
      busyRef.current = at;
      setBusyAt(at);
    } else if (!b && busyRef.current !== null) {
      const held = (at - busyRef.current) / 1000;
      busyRef.current = null;
      setBusyAt(null);
      setControl((c) => (c.pausedAt ? c : { ...c, shift: c.shift - held }));
    }
  }, []);
  const { view } = useTvZone(data);
  const seconds = slides.map((s) => s.seconds);
  const pos = now ? playPosition(seconds, now.getTime() + offset, busyAt !== null ? { ...control, pausedAt: control.pausedAt ?? busyAt } : control) : { index: 0, lap: 0, remaining: 0, elapsed: 0 };
  const index = pos.index;
  const cycle = pos.lap * Math.max(1, slides.length) + pos.index;
  const current = slides.length ? slides[index % slides.length] : null;
  const paused = !!control.pausedAt;

  // New control from the server after a page refresh replaces any local change.
  // Compared by value: the minute refresh hands back an equal copy, which must
  // not undo a slide someone just tapped to.
  const serverControl = sync ? JSON.stringify(sync.control) : null;
  const [seenControl, setSeenControl] = useState(serverControl);
  if (sync && serverControl !== seenControl) {
    setSeenControl(serverControl);
    setControl(sync.control);
  }

  useEffect(() => {
    const tick = () => setNow(new Date());
    const first = setTimeout(() => {
      if (sync) setOffset(sync.serverNow - Date.now());
      tick();
    }, 0);
    const c = setInterval(tick, 500);
    const r = setInterval(() => router.refresh(), 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(c);
      clearInterval(r);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  // Follow the remote and playlist edits within a few seconds.
  const lastServer = useRef(JSON.stringify(sync?.control ?? NO_CONTROL));
  useEffect(() => {
    if (!sync) return;
    lastServer.current = JSON.stringify(sync.control);
    const t = setInterval(async () => {
      try {
        const r = await fetch(`/api/screens/state?id=${sync.screenId}`, { cache: "no-store" });
        if (!r.ok) return;
        const j = (await r.json()) as { updated: string; control: Control; now: number };
        setOffset(j.now - Date.now());
        if (!sync.rev.startsWith(`${j.updated}|`)) return router.refresh();
        const k = JSON.stringify(j.control);
        if (k !== lastServer.current) {
          const before = JSON.parse(lastServer.current) as Control;
          lastServer.current = k;
          setControl(j.control);
          if (JSON.stringify(before.override) !== JSON.stringify(j.control.override)) router.refresh();
        }
      } catch {
        /* offline for a moment */
      }
    }, 5000);
    return () => clearInterval(t);
  }, [sync, router]);

  // Keep this screen's pictures on the device so it carries on without internet.
  const [cache, setCache] = useState<{ saved: number; total: number } | null>(null);
  const [offline, setOffline] = useState(false);
  const pictures = useMemo(() => mediaUrls(data), [data]);
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    let live = true;
    const onMsg = (e: MessageEvent) => {
      if (live && e.data?.type === "cv-cached") setCache({ saved: e.data.saved, total: e.data.total });
    };
    navigator.serviceWorker.addEventListener("message", onMsg);
    navigator.serviceWorker
      .register("/sw.js")
      .then(() => navigator.serviceWorker.ready)
      .then((reg) => reg.active?.postMessage({ type: "cv-cache", urls: pictures.map((u) => (u.startsWith("/") ? `${location.origin}${u}` : u)) }))
      .catch(() => {});
    const on = () => {
      setOffline(!navigator.onLine);
      if (navigator.onLine) setFailedMedia((current) => current.size ? new Set() : current);
    };
    window.addEventListener("online", on);
    window.addEventListener("offline", on);
    return () => {
      live = false;
      navigator.serviceWorker.removeEventListener("message", onMsg);
      window.removeEventListener("online", on);
      window.removeEventListener("offline", on);
    };
  }, [pictures]);

  // Paired TV: check in every 2 minutes; if it was removed in the app, go back to pairing.
  const playing = current?.type ?? null;
  useEffect(() => {
    if (!device) return;
    const ping = () =>
      fetch("/api/screens/ping", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ slide: playing, saved: cache?.saved, total: cache?.total, failedMedia: failureCount }) })
        .then((r) => r.status === 401 && window.location.reload())
        .catch(() => {});
    ping();
    const t = setInterval(ping, 120_000);
    return () => clearInterval(t);
  }, [device, playing, cache, failureCount]);

  // Touch: change just this screen (until the remote changes it again).
  const go = (i: number) => setControl((c) => jumpControl(seconds, Date.now() + offset, c, i));
  const setPaused = (p: boolean) => setControl((c) => (p ? pauseControl(Date.now() + offset, c) : playControl(Date.now() + offset, c)));

  // Studio theme: its colors and font, the salon's accent pick, and its background.
  const look = settings.look ?? cleanLook(null, settings.theme);
  const theme = themeByKey(look.theme);
  const vars = { ...themeVars(look, data.salon.accent), background: backgroundCss(look) } as React.CSSProperties;
  const background = look.background === "media" && look.mediaId ? data.media?.[look.mediaId] : undefined;
  const backdrop = background && !failedMedia.has(background.url) ? background : undefined;
  const rotate = settings.rotate ?? 0;
  // Layout and motion: a side panel that stays up, a ticker along the bottom, how slides change.
  const stage = settings.stage ?? DEFAULT_STAGE;
  const hasSide = stage.layout === "side" || stage.layout === "side-ticker";
  const tickerItems = stage.layout === "ticker" || stage.layout === "side-ticker" ? [...stage.ticker, ...(stage.tickerSpecials ? (data.specials ?? []).map((x) => `${x.text}: code ${x.code}`) : [])] : [];
  // Shape of the screen as laid out: tall screens stack the side panel and show one day at a time.
  const portrait = size.w ? size.h > size.w : rotate !== 0;
  const fit: Fit = { touch: hasTouch !== false, cols: portrait ? 1 : size.w >= 1100 ? 3 : 2, elapsed: pos.elapsed, lap: pos.lap };
  // Tabs and pause only where someone can tap them; TVs without touch play full screen.
  const touchUi = settings.touch && hasTouch === true;
  const rotated: React.CSSProperties | undefined = rotate
    ? { position: "fixed", top: 0, left: 0, width: "100vh", height: "100vw", transformOrigin: "top left", transform: rotate === 90 ? "rotate(90deg) translateY(-100%)" : "rotate(-90deg) translateX(-100%)", overflow: "hidden" }
    : undefined;
  return (
    <div
      ref={rootRef}
      className={`@container screen-player tv-focus ${themeFontVars} ${stage.motion ? "cv-motion" : ""} relative isolate flex min-h-dvh flex-col gap-4 p-4 pb-7 text-foreground @2xl:p-6 @2xl:pb-8 @5xl:p-10 @5xl:pb-12 ${theme.caps ? "[&_.font-display]:uppercase [&_.font-display]:tracking-wide" : ""} ${rotate ? "min-h-0" : ""}`}
      style={{ ...vars, ...rotated }}
    >
      {backdrop && (
        <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden" aria-hidden="true">
          {backdrop.kind === "video" ? (
            <video src={backdrop.url} onError={() => mediaFailed(backdrop.url)} autoPlay muted loop playsInline className="size-full object-cover" />
          ) : (
            <img src={backdrop.url} onError={() => mediaFailed(backdrop.url)} alt="" className="cv-photo size-full object-cover" />
          )}
          {/* Darkened on dark themes, washed light on light ones, so the words stay readable. */}
          <div className="absolute inset-0" style={{ background: theme.dark ? "#000" : theme.colors.background, opacity: look.dim / 100 }} />
        </div>
      )}
      {settings.header && (
        <header className="flex items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3 @2xl:gap-4">
            {data.salon.logoUrl ? (
              <SalonLogo
                url={data.salon.logoUrl}
                name={data.salon.name}
                // White only reads on the dark looks.
                look={{ logoStyle: data.salon.logoLook?.logoStyle ?? "badge", logoTint: theme.dark ? (data.salon.logoLook?.logoTint ?? "original") : "original" }}
                tileClass="size-10 rounded-xl @2xl:size-14"
                freeClass="h-10 w-auto max-w-[30vw] @2xl:h-14"
              />
            ) : (
              <img src={theme.dark ? "/brand/mark-ivory.png" : "/brand/mark-dark.png"} alt="" className="h-9 w-auto shrink-0 @2xl:h-12" />
            )}
            <div className="min-w-0">
              <p className="truncate font-display text-2xl leading-none @2xl:text-4xl">{data.salon.name}</p>
              <p className="mt-1 text-sm text-muted @2xl:text-lg">{formatDay(data.salon.today, { weekday: "long", month: "long", day: "numeric" })}</p>
            </div>
          </div>
          <p className="shrink-0 font-mono text-2xl tabular-nums @2xl:text-5xl" aria-live="off">{now ? <>{time(now.toISOString(), view)} <span className="text-base text-muted @2xl:text-2xl">{tzAbbrev(now, view)}</span></> : ""}</p>
        </header>
      )}

      <div className={`flex min-h-0 flex-1 gap-4 ${portrait ? "flex-col" : "flex-row"}`}>
      <main className={`@container relative flex min-w-0 flex-1 flex-col overflow-hidden rounded-3xl border border-line p-5 @2xl:p-8 ${backdrop ? "bg-surface/80 backdrop-blur-sm" : "bg-surface"}`}>
        {current ? (
          <FitContext.Provider value={fit}>
            <SlideFrame key={`${current.id}-${cycle}`} slide={current} data={data} cycle={cycle} now={now} clientCard={clientCard} onBusy={setBusy} failed={failedMedia} onMediaError={mediaFailed} className={`cv-in-${stage.transition}`} />
          </FitContext.Provider>
        ) : (
          off ? (
            <div className="m-auto text-center">
              <p className="text-3xl font-semibold @2xl:text-4xl">{name} is turned off</p>
              <p className="mt-3 text-lg text-muted @2xl:text-xl">Turn it on under Screens in the app. This TV stays connected and starts showing it again.</p>
            </div>
          ) : (
            <p className="m-auto text-center text-xl text-muted">This screen has no slides yet. Add some under Screens in the app.</p>
          )
        )}
      </main>
      {hasSide && (
        <aside className={`flex shrink-0 flex-col justify-center overflow-hidden rounded-3xl border border-line p-5 @2xl:p-6 ${portrait ? "w-full" : "w-[27%] min-w-56"} ${backdrop ? "bg-surface/80 backdrop-blur-sm" : "bg-surface"}`}>
          <SideView kind={stage.side} data={data} />
        </aside>
      )}
      </div>
      {tickerItems.length > 0 && (
        <div className={`overflow-hidden rounded-2xl border border-line py-2.5 ${backdrop ? "bg-surface/80 backdrop-blur-sm" : "bg-surface"}`} aria-hidden="true">
          <div className="cv-ticker flex w-max whitespace-nowrap text-xl @2xl:text-2xl" style={{ animationDuration: `${Math.max(24, tickerItems.join("").length * 0.3)}s` }}>
            {[...tickerItems, ...tickerItems].map((t, i) => (
              <span key={i} className="flex items-center">
                <span className="px-8">{t}</span>
                <span className="text-accent">✦</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {touchUi && slides.length > 1 ? (
        <nav aria-label={`${name} views`} className="flex flex-wrap items-center gap-2">
          {slides.map((s, i) => (
            <button key={s.id} onClick={() => go(i)} aria-current={i === index % slides.length} className={`rounded-full border px-4 py-2.5 text-base ${i === index % slides.length ? "border-accent bg-accent text-on-accent" : "border-line"}`}>
              {s.title && s.type !== "message" ? s.title : SLIDES[s.type].label}
            </button>
          ))}
          <button onClick={() => setPaused(!paused)} className="ml-auto rounded-full border border-line px-4 py-2.5 text-base" aria-pressed={paused}>
            {paused ? "▶ Play" : "❚❚ Pause"}
          </button>
        </nav>
      ) : slides.length > 1 ? (
        <div className="flex justify-center gap-1.5" aria-hidden="true">
          {slides.map((s, i) => <span key={s.id} className={`h-1.5 rounded-full transition-all ${i === index % slides.length ? "w-6 bg-accent" : "w-1.5 bg-line"}`} />)}
        </div>
      ) : null}
      {offline && <p className="fixed bottom-2 left-1/2 -translate-x-1/2 rounded-full border border-line bg-surface px-4 py-1.5 text-sm text-muted">No internet: playing saved content</p>}
      {device && <DeviceLock api={device} />}
      <p className="pointer-events-none absolute bottom-1.5 left-3 flex items-center gap-1 text-[10px] tracking-wide text-muted" aria-hidden="true">
        <BrandMark className="h-2.5 w-auto text-water" />
        <span>Chairvana.app · Studio Design · {theme.name}</span>
      </p>
      <style>{MOTION_CSS}</style>
    </div>
  );
}

/**
 * How slides come in (fade, slide across, zoom, cut), photos that slowly zoom,
 * headlines that rise in, and the ticker. Nothing moves for anyone whose device
 * asks for less motion.
 */
const MOTION_CSS = `
@keyframes cvFade { from { opacity: 0 } to { opacity: 1 } }
@keyframes cvSlide { from { opacity: 0; transform: translateX(48px) } to { opacity: 1; transform: none } }
@keyframes cvZoom { from { opacity: 0; transform: scale(.94) } to { opacity: 1; transform: none } }
@keyframes cvRise { from { opacity: 0; transform: translateY(14px) } to { opacity: 1; transform: none } }
@keyframes cvKen { from { transform: scale(1) } to { transform: scale(1.08) translate(-1%, -1%) } }
@keyframes cvTicker { from { transform: translateX(0) } to { transform: translateX(-50%) } }
.cv-ticker { animation: cvTicker 30s linear infinite }
@media (prefers-reduced-motion: no-preference) {
  .cv-in-fade { animation: cvFade .7s ease both }
  .cv-in-slide { animation: cvSlide .7s cubic-bezier(.2,.7,.2,1) both }
  .cv-in-zoom { animation: cvZoom .8s ease both }
  .cv-motion [class*="cv-in-"] .font-display { animation: cvRise .9s .15s ease both }
  .cv-motion .cv-photo { animation: cvKen 24s ease-in-out infinite alternate }
}
@media (prefers-reduced-motion: reduce) { .cv-ticker { animation: none } }
`;

/** The panel that stays up beside the slides. */
function SideView({ kind, data }: { kind: SidePanel; data: ScreenData }) {
  const { view, abbr } = useTvZone(data);
  switch (kind) {
    case "walkins": {
      const w = data.walkins;
      if (!w?.on) return <p className="text-xl text-muted">Walk-ins are by appointment today.</p>;
      return (
        <div className="space-y-2 text-center">
          <p className="text-sm font-semibold uppercase tracking-[0.14em] text-muted">Walk-in wait</p>
          <p className="font-display text-5xl leading-tight">{w.anyone}</p>
          <p className="text-lg text-muted">{w.inLine ? `${w.inLine} ${w.inLine === 1 ? "person" : "people"} in line` : "No one in line"}</p>
          {w.joinUrl && <div className="mx-auto mt-3 w-fit rounded-2xl bg-white p-3"><QRCode text={w.joinUrl} className="size-32" label="Join the line" /></div>}
          {w.joinUrl && <p className="text-base">Scan to join the line</p>}
        </div>
      );
    }
    case "book":
      return (
        <div className="space-y-3 text-center">
          <p className="text-sm font-semibold uppercase tracking-[0.14em] text-muted">Book online</p>
          <div className="mx-auto w-fit rounded-2xl bg-white p-3"><QRCode text={data.salon.bookUrl} className="size-40" label="Scan to book" /></div>
          <p className="font-mono text-sm [overflow-wrap:anywhere]">{data.salon.shortUrl}</p>
        </div>
      );
    case "openings": {
      const list = (data.openings ?? []).slice(0, 4);
      return (
        <div className="space-y-3">
          <p className="text-sm font-semibold uppercase tracking-[0.14em] text-muted">Open today · {abbr}</p>
          {list.length ? (
            <ul className="space-y-2 text-xl">
              {list.map((o) => (
                <li key={`${o.stylist}${o.start}`} className="flex justify-between gap-3 border-b border-line pb-1.5">
                  <span className="truncate">{o.stylist}</span>
                  <span className="font-mono">{time(o.start, view)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-lg text-muted">Fully booked today.</p>
          )}
        </div>
      );
    }
    case "hours": {
      const h = data.hours;
      if (!h) return null;
      return (
        <div className="space-y-3 text-center">
          <p className={`mx-auto w-fit rounded-2xl px-6 py-2 font-display text-5xl tracking-wide ${h.status.open ? "bg-accent text-on-accent" : "border-2 border-line"}`}>{h.status.open ? "OPEN" : "CLOSED"}</p>
          <p className="text-xl">{h.status.line}</p>
        </div>
      );
    }
  }
}

function pick<T>(list: T[], cycle: number, n: number): T[] {
  if (list.length <= n) return list;
  const start = (cycle * n) % list.length;
  return Array.from({ length: n }, (_, i) => list[(start + i) % list.length]);
}

function Title({ children, sub }: { children: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="mb-5">
      <h2 className="font-display text-4xl leading-tight @2xl:text-5xl">{children}</h2>
      {sub && <p className="mt-1 text-lg text-muted @2xl:text-xl">{sub}</p>}
    </div>
  );
}

type SlideViewProps = { slide: Slide; data: ScreenData; cycle: number; now: Date | null; clientCard?: ClientCardApi; onBusy: (busy: boolean) => void; failed?: ReadonlySet<string>; onMediaError?: (url: string) => void };

export function SlideFrame({ className = "", ...props }: SlideViewProps & { className?: string }) {
  const { slide, data, failed, onMediaError } = props;
  const asset = slide.bgMediaId ? data.media?.[slide.bgMediaId] : undefined;
  const backdrop = asset?.kind === "image" && !failed?.has(asset.url) ? asset : undefined;
  return (
    <>
      {backdrop && (
        <>
          <img src={backdrop.url} onError={() => onMediaError?.(backdrop.url)} alt="" className={`cv-photo absolute inset-0 size-full ${slide.photoFit === "contain" ? "object-contain" : "object-cover"}`} />
          <div className="absolute inset-0 bg-[#0f0f11]/70" aria-hidden="true" />
        </>
      )}
      <div className={`relative flex min-h-0 flex-1 flex-col justify-center ${backdrop ? "text-[#f5efe6] [--muted:#eee1ea]" : ""} ${className}`}>
        <SlideView {...props} />
      </div>
    </>
  );
}

function SlideView({ slide, data, cycle, now, clientCard, onBusy, failed, onMediaError }: SlideViewProps) {
  const fit = useContext(FitContext);
  const { view, abbr } = useTvZone(data);
  const firstName = (id?: string) => (id ? data.stylists.find((s) => s.id === id)?.name.split(" ")[0] : undefined);
  switch (slide.type) {
    case "hours": {
      const h = data.hours;
      if (!h) return null;
      return (
        <div className="grid items-center gap-8 @5xl:grid-cols-2">
          <div className="text-center @5xl:text-left">
            <p className={`inline-block rounded-2xl px-8 py-4 font-display text-7xl tracking-wide @2xl:text-8xl ${h.status.open ? "bg-accent text-on-accent" : "border-2 border-line"}`}>{h.status.open ? "OPEN" : "CLOSED"}</p>
            <p className="mt-4 text-2xl @2xl:text-3xl">{h.status.line}</p>
            {h.status.reason && h.status.reason !== "Closed" && <p className="mt-1 text-xl text-muted">{h.status.reason}</p>}
          </div>
          <ul className="space-y-2 text-xl @2xl:text-2xl">
            {h.week.map((d) => (
              <li key={d.date} className={`flex justify-between gap-4 border-b border-line pb-2 ${d.label === "Today" ? "font-semibold" : ""} ${d.closed ? "text-muted" : ""}`}>
                <span>{d.label}</span>
                <span className="text-right tabular-nums">{d.text}</span>
              </li>
            ))}
          </ul>
        </div>
      );
    }
    case "book":
      return (
        <div className="text-center">
          <Title sub="Point your phone camera at the code.">Book your next visit</Title>
          <div className="mx-auto w-fit rounded-2xl bg-white p-4"><QRCode text={data.salon.bookUrl} className="size-56 @2xl:size-72" label="Scan to book" /></div>
          <p className="mt-4 font-mono text-2xl">{data.salon.shortUrl}</p>
        </div>
      );
    case "specials": {
      if (slide.title || slide.body) return <MessageSlide slide={slide} />;
      const list = pick(data.specials ?? [], cycle, 3);
      if (!list.length) return <Empty text="No specials running right now." />;
      return (
        <div>
          <Title>Specials</Title>
          <div className="grid gap-4 @3xl:grid-cols-3">
            {list.map((s) => (
              <div key={s.code} className="rounded-2xl border border-line p-5">
                <p className="font-display text-3xl leading-tight">{s.text}</p>
                <p className="mt-3 text-lg text-muted">Use code</p>
                <p className="font-mono text-3xl tracking-widest">{s.code}</p>
                {s.until && <p className="mt-2 text-muted">Through {s.until}{s.firstVisit ? " · First visits only" : ""}</p>}
                {!s.until && s.firstVisit && <p className="mt-2 text-muted">First visits only</p>}
                {s.url && <div className="mt-3 flex items-center gap-3">
                  <div className="rounded-lg bg-white p-2"><QRCode text={s.url} className="size-20" label={`Scan to book with ${s.code}`} /></div>
                  <p className="text-sm">Scan to book with this offer</p>
                </div>}
              </div>
            ))}
          </div>
        </div>
      );
    }
    case "reviews": {
      const r = pick(data.reviews ?? [], cycle, 1)[0];
      if (!r) return <Empty text="5-star reviews will show here." />;
      return (
        <figure className="mx-auto max-w-4xl text-center">
          <p className="text-4xl text-amber-400" aria-label="5 stars">★★★★★</p>
          <blockquote className="mt-4 font-display text-4xl italic leading-snug @2xl:text-5xl">&ldquo;{r.text}&rdquo;</blockquote>
          <figcaption className="mt-4 text-2xl text-muted">{r.name}</figcaption>
        </figure>
      );
    }
    case "portfolio": {
      const mine = (data.photos ?? []).filter((p) => !slide.staffId || p.staffId === slide.staffId);
      const list = pick(mine, cycle, 3);
      if (!list.length) return <Empty text="Add photos in Settings → Salon → Look & photos." />;
      return (
        <div>
          <Title>{slide.title ?? (firstName(slide.staffId) ? `${firstName(slide.staffId)}'s work` : "Our work")}</Title>
          <div className="grid gap-4 @3xl:grid-cols-3">
            {list.map((p) => (
              <figure key={p.url} className="overflow-hidden rounded-2xl border border-line">
                <img src={p.url} alt={p.caption ?? ""} className="cv-photo aspect-[4/5] w-full object-cover" />
                {p.caption && <figcaption className="p-3 text-lg">{p.caption}</figcaption>}
              </figure>
            ))}
          </div>
        </div>
      );
    }
    case "products": {
      const list = pick(data.products ?? [], cycle, 6);
      if (!list.length) return <Empty text="Retail products in stock, with a price, show here." />;
      return (
        <div>
          <Title sub="Ask your stylist which is right for you.">{slide.title ?? "Take the salon home"}</Title>
          <ul className="grid gap-3 @2xl:grid-cols-2 @5xl:grid-cols-3">
            {list.map((p) => (
              <li key={`${p.brand}${p.name}`} className="rounded-2xl border border-line p-4">
                <p className="text-sm uppercase tracking-wide text-muted">{p.brand}</p>
                <p className="text-2xl">{p.name}</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums">{money(p.priceCents)}</p>
              </li>
            ))}
          </ul>
        </div>
      );
    }
    case "image": {
      const m = slide.mediaId ? data.media?.[slide.mediaId] : undefined;
      if (!m || m.kind === "video" || failed?.has(m.url)) return <Empty text={slide.title || "Picture unavailable"} />;
      return (
        <figure className="flex flex-1 flex-col items-center justify-center">
          <img src={m.url} onError={() => onMediaError?.(m.url)} alt={slide.title ?? m.title ?? ""} className={slide.photoFit === "cover" ? "aspect-video max-h-[70dvh] w-full rounded-2xl object-cover" : "max-h-[70dvh] w-auto max-w-full rounded-2xl object-contain"} />
          {slide.title && <figcaption className="mt-3 text-2xl">{slide.title}</figcaption>}
        </figure>
      );
    }
    case "video": {
      const m = slide.mediaId ? data.media?.[slide.mediaId] : undefined;
      if (!m || m.kind !== "video" || failed?.has(m.url)) return <Empty text={slide.title || "Video unavailable"} />;
      return (
        <figure className="flex flex-1 flex-col items-center justify-center">
          <video src={m.url} onError={() => onMediaError?.(m.url)} autoPlay muted loop playsInline className="max-h-[72dvh] w-full rounded-2xl object-contain" aria-label={slide.title ?? m.title ?? "Video"} />
          {slide.title && <figcaption className="mt-3 text-2xl">{slide.title}</figcaption>}
        </figure>
      );
    }
    case "message":
      return <MessageSlide slide={slide} />;
    case "openings": {
      const list = data.openings ?? [];
      return (
        <div>
          <Title sub={list.length ? `Times in ${abbr}. Ask at the front desk, or scan to book.` : undefined}>Open today</Title>
          {list.length ? (
            <ul className="space-y-3 text-2xl @2xl:text-3xl">
              {list.slice(0, 8).map((o) => (
                <li key={`${o.stylist}${o.start}`} className="flex justify-between gap-4 border-b border-line pb-2">
                  <span>{o.stylist}</span>
                  <span className="font-mono">{time(o.start, view)} <span className="text-lg text-muted">· {hm(o.minutes)} open</span></span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-2xl text-muted">We&rsquo;re fully booked today. Scan the booking code for the next opening.</p>
          )}
        </div>
      );
    }
    case "team":
      return (
        <div>
          <Title>Meet the team</Title>
          <ul className="grid gap-4 @2xl:grid-cols-2 @5xl:grid-cols-3">
            {data.stylists.map((s) => (
              <li key={s.id} className="rounded-2xl border border-line p-5">
                <p className="font-display text-3xl">{s.name}</p>
                {s.title && <p className="text-xl text-muted">{s.title}</p>}
              </li>
            ))}
          </ul>
        </div>
      );
    case "board": {
      const b = data.board;
      if (!b) return null;
      const cols = slide.staffId ? b.columns.filter((c) => c.staffId === slide.staffId) : b.columns;
      if (!cols.length || cols.every((c) => c.rows.every((r) => r.state === "done"))) return <NextUp line={b.next} />;
      return (
        <div className="grid gap-4 @3xl:grid-cols-2 @7xl:grid-cols-3">
          <p className="col-span-full text-lg text-muted">Times in {abbr}</p>
          {cols.map((c) => (
            <article key={c.staffId} className="rounded-2xl border border-line p-4">
              <h2 className="font-display text-3xl">{c.stylist}</h2>
              <ul className="mt-3 space-y-2">
                {c.rows.filter((r) => r.state !== "done").map((r) => (
                  <li key={r.id} className={`rounded-xl border px-4 py-3 ${r.state === "now" ? "border-accent bg-accent text-on-accent" : r.state === "here" ? "border-accent" : "border-line"}`}>
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="font-mono text-xl">{time(r.start, view)}</span>
                      <span className="text-sm font-semibold uppercase tracking-wide">{r.state === "now" ? "In the chair" : r.state === "here" ? "Checked in" : r.state === "next" ? "Next" : ""}</span>
                    </div>
                    <p className="text-2xl">{r.name}</p>
                    <p className={r.state === "now" ? "" : "text-muted"}>{r.services}</p>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      );
    }
    case "today": {
      const t = data.today;
      if (!t) return null;
      const appts = slide.staffId ? t.appts.filter((a) => a.staffId === slide.staffId) : t.appts;
      const live = appts.filter((a) => a.status !== "completed" && Date.parse(a.end) > (now?.getTime() ?? 0));
      return (
        <div>
          <Title sub={`${appts.length} appointment${appts.length === 1 ? "" : "s"} today${live.length !== appts.length ? `, ${live.length} still to go` : ""} · times in ${abbr}`}>{slide.title ?? (firstName(slide.staffId) ? `${firstName(slide.staffId)}'s day` : "Today's schedule")}</Title>
          {live.length ? (
            <ul className="divide-y divide-line">
              {live.map((a) => (
                <li key={a.id} className="grid grid-cols-[6.5rem_1fr] gap-3 py-3 @2xl:grid-cols-[8rem_1fr_auto]">
                  <span className="font-mono text-xl">{time(a.start, view)}</span>
                  <span>
                    <span className="block text-2xl">{a.name}{a.quiet && <span className="ml-2 align-middle text-base text-muted">☾ quiet</span>}</span>
                    <span className="block text-lg text-muted">{a.services.join(" + ")}{data.stylists.length > 1 && !slide.staffId ? ` · ${firstName(a.staffId)}` : ""}</span>
                    {a.notes && <span className="block text-base text-muted">Note: {a.notes}</span>}
                  </span>
                  <span className="hidden text-sm font-semibold uppercase tracking-wide @2xl:block">{a.status === "in_service" ? "In the chair" : a.status === "checked_in" ? "Checked in" : a.status === "pending" ? "Deposit due" : ""}</span>
                </li>
              ))}
            </ul>
          ) : (
            <NextUp line={t.next} />
          )}
        </div>
      );
    }
    case "week":
      return <WeekSlide data={data} staffId={slide.staffId} onBusy={onBusy} seconds={slide.seconds} />;
    case "days":
      return <DaysBreakdown data={data} staffId={slide.staffId} seconds={slide.seconds} elapsed={fit.elapsed} lap={fit.lap} title={slide.title ?? (firstName(slide.staffId) ? `${firstName(slide.staffId)}'s days` : "Day by day")} />;
    case "month":
      return <MonthSlide data={data} staffId={slide.staffId} onBusy={onBusy} seconds={slide.seconds} />;
    case "walkins": {
      const w = data.walkins;
      if (!w) return null;
      if (!w.on) return <Empty text="Walk-ins are off. Turn them on in Walk-ins." />;
      return (
        <div className="grid items-center gap-8 @5xl:grid-cols-[1fr_auto]">
          <div>
            <Title sub={w.inLine ? `${w.inLine} ${w.inLine === 1 ? "person" : "people"} in line` : "No one in line"}>Walk-in wait</Title>
            <p className="font-display text-6xl leading-tight @2xl:text-7xl">{w.anyone}</p>
            <p className="mt-1 text-2xl text-muted">with the next stylist free</p>
            {w.stylists.length > 1 && (
              <ul className="mt-6 grid gap-3 @2xl:grid-cols-2 @5xl:grid-cols-3">
                {w.stylists.map((s) => (
                  <li key={s.name} className="rounded-2xl border border-line p-4">
                    <p className="text-xl font-semibold">{s.name}</p>
                    <p className="text-2xl">{s.wait}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {w.joinUrl && (
            <div className="text-center">
              <div className="rounded-3xl bg-white p-4"><QRCode text={w.joinUrl} className="size-48 @2xl:size-56" label="Join the line" /></div>
              <p className="mt-2 text-xl">Scan to join the line</p>
            </div>
          )}
        </div>
      );
    }
    case "inventory": {
      const list = data.inventory ?? [];
      return (
        <div>
          <Title sub={list.length ? "Low or out of stock." : undefined}>Reorder</Title>
          {list.length ? (
            <ul className="grid gap-x-6 @2xl:grid-cols-2">
              {list.slice(0, 18).map((p) => (
                <li key={p.name} className="flex items-baseline justify-between gap-3 border-b border-line py-2 text-xl">
                  <span className="min-w-0 truncate">{p.name}</span>
                  <span className={`shrink-0 text-base font-semibold ${p.level === "out" ? "text-red-400" : "text-amber-300"}`}>{p.level === "out" ? "Out" : `${p.onHand} left`}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-2xl text-muted">Nothing to reorder. Everything is stocked.</p>
          )}
        </div>
      );
    }
    case "colorwheel":
      return <ColorWheel />;
    case "clientcard":
      if (!fit.touch) return <Empty text="Client lookup needs a touch screen." />;
      return clientCard ? <ClientCard api={clientCard} onBusy={onBusy} /> : <Empty text="Client lookup works on signed-in staff screens." />;
  }
}

const LOAD: Record<string, string> = {
  open: "border-accent bg-accent/25",
  busy: "border-amber-400/60 bg-amber-400/10",
  full: "border-line",
  closed: "border-line text-muted",
};

function MessageSlide({ slide }: { slide: Slide }) {
  return (
    <div className="mx-auto max-w-4xl text-center">
      {slide.title && <h2 className="font-display text-5xl leading-tight break-words @2xl:text-7xl">{slide.title}</h2>}
      {slide.body && <p className="mt-5 whitespace-pre-line break-words text-2xl leading-relaxed text-muted @2xl:text-3xl">{slide.body}</p>}
    </div>
  );
}

function DayTile({ d, label, onOpen }: { d: { load: string; booked: number; freeMinutes: number; closedReason: string | null }; label: string; onOpen?: () => void }) {
  const body = (
    <>
      <p className="text-lg font-semibold">{label}</p>
      {d.load === "closed" ? (
        <p className="mt-2 text-lg">{d.closedReason && d.closedReason !== "Closed" ? d.closedReason : "Closed"}</p>
      ) : (
        <>
          <p className="mt-2 text-3xl tabular-nums">{d.booked}</p>
          <p className="text-sm text-muted">booked</p>
          <p className="mt-1 text-lg">{d.freeMinutes >= 30 ? `${hm(d.freeMinutes)} open` : "Full"}</p>
        </>
      )}
    </>
  );
  return (
    <li className={`rounded-2xl border ${LOAD[d.load]}`}>
      {onOpen ? (
        <button type="button" onClick={onOpen} className="h-full w-full rounded-2xl p-4 text-left hover:brightness-110" aria-label={`${label}: see the appointments`}>
          {body}
        </button>
      ) : (
        <div className="p-4">{body}</div>
      )}
    </li>
  );
}

/** Which day is open, holding the screen still while it is (and letting go after two idle minutes). */
function useOpenDay(onBusy: (b: boolean) => void) {
  const [day, setDay] = useState<DateStr | null>(null);
  useEffect(() => {
    if (!day) return;
    onBusy(true);
    const t = setTimeout(() => setDay(null), 120_000);
    return () => {
      clearTimeout(t);
      onBusy(false);
    };
  }, [day, onBusy]);
  return [day, setDay] as const;
}

/** Days with anything to show can be opened; closed days with nothing booked can't. */
const canOpen = (data: ScreenData, d: { date: DateStr; load: string }) => !!data.days && (d.load !== "closed" || (data.days[d.date]?.length ?? 0) > 0);

function WeekSlide({ data, staffId, onBusy, seconds }: { data: ScreenData; staffId?: string; onBusy: (b: boolean) => void; seconds: number }) {
  const fit = useContext(FitContext);
  const [day, setDay] = useOpenDay(onBusy);
  const week = data.week ?? [];
  const open = week.find((d) => d.date === day);
  // No touch to open a day: after the overview, step through each day's appointments.
  const overview = Math.min(12, seconds * 0.4);
  if (!fit.touch && data.days && fit.elapsed >= overview) return <DaysBreakdown data={data} staffId={staffId} seconds={seconds - overview} elapsed={fit.elapsed - overview} lap={fit.lap} title="The week ahead" />;
  const tap = fit.touch && !!data.days;
  return (
    <div>
      <Title sub={tap ? "Days with open time stand out. Tap a day to see it." : "Days with open time stand out."}>The week ahead</Title>
      <ul className="grid grid-cols-2 gap-3 @2xl:grid-cols-4 @5xl:grid-cols-7">
        {week.map((d) => <DayTile key={d.date} d={d} label={d.label} onOpen={tap && canOpen(data, d) ? () => setDay(d.date) : undefined} />)}
      </ul>
      <Legend />
      {open && <DayAppointments data={data} date={open.date} summary={open} staffId={staffId} onClose={() => setDay(null)} />}
    </div>
  );
}

function MonthSlide({ data, staffId, onBusy, seconds }: { data: ScreenData; staffId?: string; onBusy: (b: boolean) => void; seconds: number }) {
  const fit = useContext(FitContext);
  const [day, setDay] = useOpenDay(onBusy);
  const m = data.month;
  if (!m) return null;
  const open = m.days.find((d) => d.date === day);
  const overview = Math.min(12, seconds * 0.4);
  if (!fit.touch && data.days && fit.elapsed >= overview) return <DaysBreakdown data={data} staffId={staffId} seconds={seconds - overview} elapsed={fit.elapsed - overview} lap={fit.lap} title="The days ahead" />;
  const tap = fit.touch && !!data.days;
  return (
    <div>
      <Title sub={tap ? "Tap a day to see it." : undefined}>{formatDay(m.first, { month: "long", year: "numeric" })}</Title>
      <div className="grid grid-cols-7 gap-1.5 text-center text-sm text-muted">{["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => <span key={d}>{d}</span>)}</div>
      <ul className="mt-1 grid grid-cols-7 gap-1.5">
        {m.days.map((d) => {
          const inner = (
            <>
              <span className="block text-lg font-semibold">{Number(d.date.slice(8))}</span>
              <span className="block truncate text-xs">{d.load === "closed" ? (d.closedReason && d.closedReason !== "Closed" ? d.closedReason : "Closed") : `${d.booked} booked`}</span>
            </>
          );
          return (
            <li key={d.date} className={`rounded-lg border text-left ${d.date.slice(0, 7) !== m.first.slice(0, 7) ? "opacity-30" : ""} ${LOAD[d.load]} ${d.date === data.salon.today ? "ring-2 ring-accent" : ""}`}>
              {tap && canOpen(data, d) ? (
                <button type="button" onClick={() => setDay(d.date)} className="w-full rounded-lg p-1.5 text-left hover:brightness-110" aria-label={`${formatDay(d.date, { weekday: "long", month: "long", day: "numeric" })}: see the appointments`}>
                  {inner}
                </button>
              ) : (
                <div className="p-1.5">{inner}</div>
              )}
            </li>
          );
        })}
      </ul>
      <Legend />
      {open && <DayAppointments data={data} date={open.date} summary={open} staffId={staffId} onClose={() => setDay(null)} />}
    </div>
  );
}

const PAGE_SECONDS = 8;

/**
 * The next 7 days, a page at a time (one day on tall screens, two or three side
 * by side on wide ones): each appointment's time, client and service. Pages
 * follow the playlist clock, so every TV on the screen shows the same one; when
 * the slide is too short for every page, the next lap carries on from there.
 */
function DaysBreakdown({ data, staffId, seconds, elapsed, lap, title }: { data: ScreenData; staffId?: string; seconds: number; elapsed: number; lap: number; title: string }) {
  const fit = useContext(FitContext);
  const { view, abbr } = useTvZone(data);
  const today = data.salon.today;
  const source = data.week ?? data.month?.days.filter((d) => d.date >= today).slice(0, 7) ?? [];
  const apptsFor = (date: DateStr) => {
    const all = data.days?.[date] ?? [];
    return staffId ? all.filter((a) => a.staffId === staffId) : all;
  };
  const days = source.filter((d) => d.load !== "closed" || apptsFor(d.date).length > 0);
  if (!days.length) return <Empty text="Closed for the next 7 days." />;
  const cols = Math.min(fit.cols, days.length);
  const pages = Math.ceil(days.length / cols);
  const perLap = Math.max(1, Math.min(pages, Math.floor(seconds / PAGE_SECONDS)));
  const page = (lap * perLap + Math.min(perLap - 1, Math.floor(Math.max(0, elapsed) / (seconds / perLap)))) % pages;
  const shown = days.slice(page * cols, page * cols + cols);
  const many = data.stylists.length > 1 && !staffId;
  const who = (id: string) => data.stylists.find((s) => s.id === id)?.name.split(" ")[0] ?? "";
  const rows = cols === 1 ? 9 : 7;
  return (
    <div className="flex min-h-0 flex-col">
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <h2 className="font-display text-4xl leading-tight @2xl:text-5xl @7xl:text-6xl">{title}</h2>
        <p className="shrink-0 text-lg tabular-nums text-muted">Times in {abbr}{pages > 1 ? ` · ${page + 1} of ${pages}` : ""}</p>
      </div>
      <div key={page} className="cv-in-fade grid min-h-0 gap-4" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {shown.map((d) => {
          const appts = apptsFor(d.date);
          const list = appts.slice(0, rows);
          return (
            <section key={d.date} className="min-w-0 rounded-2xl border border-line p-4 @2xl:p-5">
              <h3 className="text-2xl font-semibold @2xl:text-3xl @7xl:text-4xl">{d.date === today ? "Today" : formatDay(d.date, { weekday: "long", month: "short", day: "numeric" })}</h3>
              <p className="text-lg text-muted @7xl:text-xl">
                {d.load === "closed" ? (d.closedReason && d.closedReason !== "Closed" ? `Closed: ${d.closedReason}` : "Closed") : `${appts.length} booked${d.freeMinutes >= 30 ? ` · ${hm(d.freeMinutes)} open` : " · full"}`}
              </p>
              {list.length ? (
                <ul className="mt-2 divide-y divide-line">
                  {list.map((a) => (
                    <li key={a.id} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 py-2">
                      <span className="font-mono text-xl @7xl:text-2xl">{time(a.start, view)}</span>
                      <span className="min-w-0">
                        <span className="block truncate text-xl @7xl:text-3xl">{a.name}</span>
                        <span className="block truncate text-base text-muted @7xl:text-xl">{a.services.join(" + ")}{many ? ` · ${who(a.staffId)}` : ""}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-xl text-muted">Nothing booked yet.</p>
              )}
              {appts.length > list.length && <p className="mt-1 text-base text-muted">+ {appts.length - list.length} more</p>}
            </section>
          );
        })}
      </div>
    </div>
  );
}

/** One day's appointments, over the week or month. */
function DayAppointments({ data, date, summary, staffId, onClose }: { data: ScreenData; date: DateStr; summary: { load: string; freeMinutes: number; closedReason: string | null }; staffId?: string; onClose: () => void }) {
  const { view, abbr } = useTvZone(data);
  const all = data.days?.[date] ?? [];
  const appts = staffId ? all.filter((a) => a.staffId === staffId) : all;
  const many = data.stylists.length > 1 && !staffId;
  const who = (id: string) => data.stylists.find((s) => s.id === id)?.name.split(" ")[0] ?? "";
  const heading = date === data.salon.today ? "Today" : formatDay(date, { weekday: "long", month: "long", day: "numeric" });
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60 p-3 @2xl:items-center @2xl:p-8" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={`${heading}: appointments`} className="max-h-[90dvh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-line bg-background p-5 text-foreground shadow-2xl @2xl:p-8" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-3xl @2xl:text-4xl">{heading}</h2>
            <p className="mt-1 text-lg text-muted">
              {summary.load === "closed" ? (summary.closedReason && summary.closedReason !== "Closed" ? `Closed: ${summary.closedReason}` : "Closed") : `${appts.length} booked${summary.freeMinutes >= 30 ? ` · ${hm(summary.freeMinutes)} open` : " · full"} · times in ${abbr}`}
            </p>
          </div>
          <button type="button" autoFocus onClick={onClose} className="rounded-full border border-line px-4 py-2 text-lg" aria-label="Close">Close</button>
        </div>
        {appts.length ? (
          <ul className="mt-4 divide-y divide-line">
            {appts.map((a) => (
              <li key={a.id} className="grid grid-cols-[6.5rem_1fr] gap-3 py-3 @2xl:grid-cols-[8rem_1fr_auto]">
                <span className="font-mono text-xl">{time(a.start, view)}</span>
                <span>
                  <span className="block text-2xl">{a.name}{a.quiet && <span className="ml-2 align-middle text-base text-muted">☾ quiet</span>}</span>
                  <span className="block text-lg text-muted">{a.services.join(" + ")}{many ? ` · ${who(a.staffId)}` : ""} · until {time(a.end, view)}</span>
                  {a.notes && <span className="block text-base text-muted">Note: {a.notes}</span>}
                </span>
                <span className="hidden text-sm font-semibold uppercase tracking-wide @2xl:block">{a.status === "completed" ? "Done" : a.status === "in_service" ? "In the chair" : a.status === "checked_in" ? "Checked in" : a.status === "pending" ? "Deposit due" : ""}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-6 text-2xl text-muted">Nothing booked{summary.load === "closed" ? "" : " yet"}.</p>
        )}
      </div>
    </div>
  );
}

function Legend() {
  return (
    <p className="mt-4 flex flex-wrap gap-4 text-sm text-muted">
      <span><span className="mr-1 inline-block size-3 rounded-sm border border-accent bg-accent/25 align-middle" />Plenty open</span>
      <span><span className="mr-1 inline-block size-3 rounded-sm border border-amber-400/60 bg-amber-400/10 align-middle" />A little open</span>
      <span><span className="mr-1 inline-block size-3 rounded-sm border border-line align-middle" />Full or closed</span>
    </p>
  );
}

function NextUp({ line }: { line: string | null }) {
  return <p className="mx-auto max-w-3xl text-center font-display text-3xl leading-snug @2xl:text-4xl">{line ?? "No more appointments today."}</p>;
}

function Empty({ text }: { text: string }) {
  return <p className="m-auto text-center text-2xl text-muted">{text}</p>;
}


function DeviceLock({ api }: { api: DeviceApi }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const unpair = async () => {
    setBusy(true);
    const r = await api.unpair(pin);
    setBusy(false);
    if (r.ok) router.refresh();
    else setError(r.error);
  };
  return (
    <>
      <button onClick={() => setOpen(true)} className="fixed bottom-2 right-2 size-8 rounded-full text-sm opacity-20 hover:opacity-80 focus:opacity-80" aria-label="Screen settings">🔒</button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="lock-title" className="w-full max-w-sm space-y-3 rounded-2xl border border-line bg-surface p-5">
            <h2 id="lock-title" className="text-xl font-semibold">Unpair this TV?</h2>
            <p className="text-sm text-muted">It goes back to the setup code. You can pair it again any time.</p>
            {api.hasPin && <input autoFocus inputMode="numeric" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} placeholder="Exit PIN" aria-label="Exit PIN" className="w-full rounded-xl border border-line bg-background px-4 py-3 text-center font-mono text-2xl tracking-widest" />}
            {error && <p role="alert" className="text-sm font-semibold text-red-300">{error}</p>}
            <div className="flex gap-2">
              <button className="flex-1 rounded-full border border-line px-4 py-2.5" onClick={() => { setOpen(false); setPin(""); setError(null); }}>Cancel</button>
              <button className="flex-1 rounded-full bg-accent px-4 py-2.5 font-semibold text-on-accent disabled:opacity-50" disabled={busy || (api.hasPin && pin.length < 4)} onClick={unpair}>Unpair</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/** Every picture this screen may show (to keep on the device). */
function mediaUrls(d: ScreenData): string[] {
  return [
    ...(d.salon.logoUrl ? [d.salon.logoUrl] : []),
    "/brand/mark-ivory.png",
    ...(d.photos ?? []).map((p) => p.url),
    // Videos stream in pieces, so they aren't saved for offline.
    ...Object.values(d.media ?? {}).filter((m) => m.kind !== "video").map((m) => m.url),
  ];
}
