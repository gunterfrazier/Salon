import { cleanSchedule, type ScheduleRule } from "./playback";
import { cleanLook, type Look } from "./themes";

/** Screens around the salon: what each slide is, who may see it, and ready-made playlists. */

export type Audience = "public" | "staff";

export const SLIDE_TYPES = [
  "hours", "book", "specials", "reviews", "portfolio", "products", "image", "video", "message", "openings", "walkins", "team", "board",
  "today", "week", "days", "month", "inventory", "colorwheel", "clientcard",
] as const;
export type SlideType = (typeof SLIDE_TYPES)[number];

export interface SlideInfo {
  label: string;
  hint: string;
  /** public = safe for a screen anyone can see; staff = only on signed-in screens. */
  audience: Audience;
  seconds: number;
  /** Needs a touch screen to be useful. */
  touch?: boolean;
}

export const SLIDES: Record<SlideType, SlideInfo> = {
  hours: { label: "Hours sign", hint: "Open or closed right now, this week's hours and upcoming holiday closures.", audience: "public", seconds: 20 },
  book: { label: "Book online", hint: "A QR code and your short link.", audience: "public", seconds: 15 },
  specials: { label: "Specials", hint: "Your active promo codes.", audience: "public", seconds: 12 },
  reviews: { label: "5-star reviews", hint: "Your newest 5-star reviews, one at a time.", audience: "public", seconds: 12 },
  portfolio: { label: "Our work", hint: "Photos from your portfolio. Pick a stylist to show only their work.", audience: "public", seconds: 8 },
  products: { label: "Products", hint: "Retail products in stock, with prices.", audience: "public", seconds: 10 },
  image: { label: "Picture", hint: "A design from the Graphics studio, an upload or brand material.", audience: "public", seconds: 12 },
  video: { label: "Video", hint: "A short silent video loop (MP4 or WebM), like a brand clip.", audience: "public", seconds: 20 },
  message: { label: "Message", hint: "Your own headline and text: holiday hours, news, a welcome.", audience: "public", seconds: 12 },
  openings: { label: "Open times today", hint: "Times still open today (no client names).", audience: "public", seconds: 12 },
  walkins: { label: "Walk-in wait", hint: "The current walk-in wait for anyone and each stylist, and how many are in line.", audience: "public", seconds: 15 },
  team: { label: "Meet the team", hint: "Your stylists and their specialties.", audience: "public", seconds: 12 },
  board: { label: "Who's in the chair", hint: "Today's appointments, first name and last initial only.", audience: "public", seconds: 20 },
  today: { label: "Today's schedule", hint: "Every appointment today with client names, services and notes.", audience: "staff", seconds: 30 },
  week: { label: "This week", hint: "Seven days at a glance; days with open time stand out. On screens without touch it then steps through each day's appointments.", audience: "staff", seconds: 30 },
  days: { label: "Day by day", hint: "The next 7 days one at a time: each appointment's time, client and service.", audience: "staff", seconds: 40 },
  month: { label: "This month", hint: "The month at a glance with booked and open days. On screens without touch it then steps through the coming days.", audience: "staff", seconds: 30 },
  inventory: { label: "Stock to reorder", hint: "Products that are low or out.", audience: "staff", seconds: 15 },
  colorwheel: { label: "Color wheel", hint: "Levels, tones and what neutralizes what.", audience: "staff", seconds: 30 },
  clientcard: { label: "Client card", hint: "Look up a client's formulas and notes (touch screens).", audience: "staff", seconds: 60, touch: true },
};

export interface Slide {
  id: string;
  type: SlideType;
  seconds: number;
  /** message: headline; image: caption. */
  title?: string;
  /** message: text. */
  body?: string;
  /** image / video: signage_media id. */
  mediaId?: string;
  /** A picture behind the slide (dimmed so the words stay readable). */
  bgMediaId?: string;
  /** Optional override for the legacy picture or backdrop framing. */
  photoFit?: "contain" | "cover";
  /** portfolio / board / today: only this stylist. */
  staffId?: string;
  /** Stop showing after this date (YYYY-MM-DD), e.g. holiday hours. */
  until?: string;
}

/** What stays up beside the slides in a split layout. */
export type SidePanel = "walkins" | "book" | "openings" | "hours";
export const SIDE_PANELS: { key: SidePanel; label: string; hint: string }[] = [
  { key: "walkins", label: "Walk-in wait", hint: "The current wait and the join-the-line code." },
  { key: "book", label: "Booking code", hint: "A QR code to book online." },
  { key: "openings", label: "Open times today", hint: "The next few open times." },
  { key: "hours", label: "Open or closed", hint: "Open now and today's hours." },
];
export const TRANSITIONS = [
  { key: "fade", label: "Fade" },
  { key: "slide", label: "Slide across" },
  { key: "zoom", label: "Zoom in" },
  { key: "cut", label: "Cut (no animation)" },
] as const;
export type Transition = (typeof TRANSITIONS)[number]["key"];

/** Layout and motion around the playlist. */
export interface Stage {
  /** full = slides only; side = a panel that stays up; ticker = a line running along the bottom. */
  layout: "full" | "side" | "ticker" | "side-ticker";
  side: SidePanel;
  /** The salon's own ticker lines (holiday hours, a welcome). */
  ticker: string[];
  /** Run active specials along the ticker too. */
  tickerSpecials: boolean;
  transition: Transition;
  /** Slow zoom on photos and headlines that rise in. Off = less motion. */
  motion: boolean;
}

export const DEFAULT_STAGE: Stage = { layout: "full", side: "walkins", ticker: [], tickerSpecials: true, transition: "fade", motion: true };

export function cleanStage(raw: unknown): Stage {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const layout = r.layout === "side" || r.layout === "ticker" || r.layout === "side-ticker" ? r.layout : "full";
  const side = SIDE_PANELS.some((p) => p.key === r.side) ? (r.side as SidePanel) : DEFAULT_STAGE.side;
  const ticker = Array.isArray(r.ticker) ? r.ticker.map((t) => (typeof t === "string" ? t.replace(/\s+/g, " ").trim().slice(0, 120) : "")).filter(Boolean).slice(0, 6) : [];
  const transition = TRANSITIONS.some((t) => t.key === r.transition) ? (r.transition as Transition) : DEFAULT_STAGE.transition;
  return { layout, side, ticker, tickerSpecials: r.tickerSpecials !== false, transition, motion: r.motion !== false };
}

/** Slide data a layout needs beyond the playlist's own (its side panel, the ticker's specials). */
export function stageNeeds(st: Stage): SlideType[] {
  const out: SlideType[] = [];
  if (st.layout === "side" || st.layout === "side-ticker") out.push(st.side === "book" ? "book" : st.side);
  if ((st.layout === "ticker" || st.layout === "side-ticker") && st.tickerSpecials) out.push("specials");
  return out;
}

export interface ScreenSettings {
  /** Tabs to switch slides, pause button, client lookup: shown only on devices with a touch screen. */
  touch: boolean;
  /** Show the clock and salon name across the top. */
  header: boolean;
  /** Before Studio themes: dark = black, light = cream, brand = your accent color (read into `look`). */
  theme?: "dark" | "light" | "brand";
  /** Studio theme, accent, background and dimming. */
  look?: Look;
  /** Layout (side panel, ticker), transitions and motion. */
  stage?: Stage;
  /** Turn the picture for a TV mounted on its side (when the TV can't rotate it itself). */
  rotate?: 0 | 90 | 270;
  /** 4–6 digits needed to unpair a TV from the screen itself. Never sent to the screen. */
  exitPin?: string | null;
  /** Times of day another screen's playlist plays here. */
  schedule?: ScheduleRule[];
  /** When the salon is closed, play this screen's playlist (e.g. a window sign's hours). */
  whenClosed?: string | null;
}

export const DEFAULT_SETTINGS: ScreenSettings = { touch: false, header: true, theme: "dark", rotate: 0 };

export interface Template {
  key: string;
  name: string;
  hint: string;
  audience: Audience;
  touch: boolean;
  slides: SlideType[];
}

export const TEMPLATES: Template[] = [
  { key: "window", name: "Front window sign", hint: "Open/closed and hours, facing the street.", audience: "public", touch: false, slides: ["hours", "book"] },
  { key: "lobby", name: "Waiting area", hint: "Promotions, products, your work and reviews.", audience: "public", touch: false, slides: ["board", "specials", "portfolio", "products", "reviews", "book"] },
  { key: "station", name: "Stylist station", hint: "Today's clients and the week's open time.", audience: "staff", touch: true, slides: ["today", "week"] },
  { key: "desk", name: "Front desk", hint: "Schedule, open days and what to reorder.", audience: "staff", touch: true, slides: ["today", "week", "month", "inventory"] },
  { key: "colorbar", name: "Color bar", hint: "Color wheel, client formulas and stock.", audience: "staff", touch: true, slides: ["clientcard", "colorwheel", "inventory"] },
  { key: "blank", name: "Start from scratch", hint: "An empty playlist.", audience: "public", touch: false, slides: [] },
];

const newId = () => Math.random().toString(36).slice(2, 10);

/** A playlist from a template's slide types. */
export function fromTemplate(t: Template): Slide[] {
  return t.slides.map((type) => ({ id: newId(), type, seconds: SLIDES[type].seconds }));
}

/** A new slide of a type, with its usual time on screen. */
export function newSlide(type: SlideType): Slide {
  return { id: newId(), type, seconds: SLIDES[type].seconds };
}

const UUID = /^[0-9a-f-]{36}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);

/**
 * Only known slides, sensible times and short texts. Public screens never keep
 * staff-only slides, so a client's details can't end up in a shop window.
 */
export function cleanPlaylist(raw: unknown, audience: Audience): Slide[] {
  if (!Array.isArray(raw)) return [];
  const out: Slide[] = [];
  for (const r of raw.slice(0, 40)) {
    if (!r || typeof r !== "object") continue;
    const s = r as Record<string, unknown>;
    const type = s.type as SlideType;
    if (!SLIDE_TYPES.includes(type)) continue;
    if (audience === "public" && SLIDES[type].audience === "staff") continue;
    const seconds = typeof s.seconds === "number" && Number.isFinite(s.seconds) ? Math.min(Math.max(Math.round(s.seconds), 5), 600) : SLIDES[type].seconds;
    const slide: Slide = { id: typeof s.id === "string" && /^[a-z0-9]{4,16}$/.test(s.id) ? s.id : newId(), type, seconds };
    const title = text(s.title, 80);
    const body = text(s.body, 400);
    if (title) slide.title = title;
    if (body) slide.body = body;
    if (typeof s.mediaId === "string" && UUID.test(s.mediaId)) slide.mediaId = s.mediaId;
    if (typeof s.bgMediaId === "string" && UUID.test(s.bgMediaId) && type !== "image" && type !== "video") slide.bgMediaId = s.bgMediaId;
    if (s.photoFit === "contain" || s.photoFit === "cover") slide.photoFit = s.photoFit;
    if (typeof s.staffId === "string" && UUID.test(s.staffId)) slide.staffId = s.staffId;
    if (typeof s.until === "string" && DATE.test(s.until)) slide.until = s.until;
    if ((type === "image" || type === "video") && !slide.mediaId) continue;
    if (type === "message" && !slide.title && !slide.body) continue;
    out.push(slide);
  }
  return out;
}

export function cleanSettings(raw: unknown): ScreenSettings {
  const r = (raw ?? {}) as Record<string, unknown>;
  const pin = typeof r.exitPin === "string" && /^\d{4,6}$/.test(r.exitPin) ? r.exitPin : null;
  const schedule = cleanSchedule(r.schedule);
  const whenClosed = typeof r.whenClosed === "string" && /^[0-9a-f-]{36}$/.test(r.whenClosed) ? r.whenClosed : null;
  const theme = r.theme === "light" || r.theme === "brand" ? r.theme : "dark";
  const rotate = r.rotate === 90 || r.rotate === 270 ? r.rotate : 0;
  const look = cleanLook(r.look, r.theme);
  const stage = cleanStage(r.stage);
  return { touch: r.touch === true, header: r.header !== false, theme, look, stage, rotate, ...(pin ? { exitPin: pin } : {}), ...(schedule.length ? { schedule } : {}), ...(whenClosed ? { whenClosed } : {}) };
}

/** Settings safe to hand to the screen itself (no PIN). */
export function playerSettings(s: ScreenSettings): ScreenSettings {
  return { touch: s.touch, header: s.header, theme: s.theme ?? "dark", look: s.look ?? cleanLook(null, s.theme), stage: s.stage ?? DEFAULT_STAGE, rotate: s.rotate ?? 0 };
}

/** Slides still running today (an "until" date in the past drops out). */
export function liveSlides(playlist: Slide[], today: string): Slide[] {
  return playlist.filter((s) => !s.until || s.until >= today);
}
