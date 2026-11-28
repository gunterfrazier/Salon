/**
 * Chairvana Studio themes for screens. Each theme locks its layout, fonts and
 * credit; a salon picks one of its accent colors (or its own brand color), one
 * of its backgrounds or its own picture or video, and how dark the backdrop is.
 * The first five come free with the app; paid themes and packs come later.
 */

export type ThemeKey = "midnight" | "linen" | "blush" | "barber" | "sage";

export interface Theme {
  key: ThemeKey;
  name: string;
  hint: string;
  /** Dark or light ground (logos, overlays and the badge follow it). */
  dark: boolean;
  colors: { background: string; surface: string; foreground: string; muted: string; line: string };
  /** The accent choices; the first is the theme's own. */
  accents: string[];
  /** Headline font: a CSS variable set by the screen player's fonts. */
  display: "cormorant" | "playfair" | "oswald" | "marcellus";
  /** Headlines in capitals with a little tracking (Barber Classic). */
  caps: boolean;
  /** Backgrounds made from the theme's own colors. */
  backgrounds: { key: string; label: string; css: string }[];
  /** Included with the app. */
  free: boolean;
}

const glow = (c: string, base: string) => `radial-gradient(120% 120% at 0% 0%, color-mix(in srgb, ${c} 28%, ${base}) 0%, ${base} 65%)`;

export const THEMES: Theme[] = [
  {
    key: "midnight", name: "Midnight", hint: "Chairvana's own dark look", dark: true,
    colors: { background: "#0f0f11", surface: "#17171b", foreground: "#f5efe6", muted: "#a8a39b", line: "#2a2a30" },
    accents: ["#b9dcf2", "#e8c4a0", "#c9b8e8", "#a8d5ba"], display: "cormorant", caps: false, free: true,
    backgrounds: [
      { key: "plain", label: "Plain", css: "#0f0f11" },
      { key: "glow", label: "Accent glow", css: glow("var(--accent)", "#0f0f11") },
      { key: "dusk", label: "Dusk", css: "linear-gradient(160deg, #1b1d26 0%, #0f0f11 70%)" },
    ],
  },
  {
    key: "linen", name: "Linen", hint: "Light and calm for bright salons", dark: false,
    colors: { background: "#f6f3ec", surface: "#ffffff", foreground: "#171513", muted: "#5c5750", line: "#e2dbcf" },
    accents: ["#3f6a84", "#8a5a44", "#5b6b3f", "#6b4e7a"], display: "cormorant", caps: false, free: true,
    backgrounds: [
      { key: "plain", label: "Plain", css: "#f6f3ec" },
      { key: "glow", label: "Accent glow", css: glow("var(--accent)", "#f6f3ec") },
      { key: "sand", label: "Sand", css: "linear-gradient(170deg, #efe7da 0%, #f6f3ec 60%)" },
    ],
  },
  {
    key: "blush", name: "Blush", hint: "Soft and warm for color and bridal studios", dark: false,
    colors: { background: "#f4e6e1", surface: "#fbf3f0", foreground: "#3a2230", muted: "#6e5562", line: "#e6cfc8" },
    accents: ["#9a4a44", "#7a4e6e", "#8c5b3c", "#4f6a7a"], display: "playfair", caps: false, free: true,
    backgrounds: [
      { key: "plain", label: "Plain", css: "#f4e6e1" },
      { key: "glow", label: "Accent glow", css: glow("var(--accent)", "#f4e6e1") },
      { key: "petal", label: "Petal", css: "linear-gradient(160deg, #f8ece8 0%, #efdad3 100%)" },
    ],
  },
  {
    key: "barber", name: "Barber Classic", hint: "Bold and classic for barbershops", dark: true,
    colors: { background: "#1c1d20", surface: "#25272b", foreground: "#efe6d2", muted: "#b3aa98", line: "#34363b" },
    accents: ["#c9a15b", "#d07a6e", "#7fa0b8", "#9db07a"], display: "oswald", caps: true, free: true,
    backgrounds: [
      { key: "plain", label: "Plain", css: "#1c1d20" },
      { key: "glow", label: "Accent glow", css: glow("var(--accent)", "#1c1d20") },
      { key: "leather", label: "Leather", css: "linear-gradient(160deg, #2a2522 0%, #1c1d20 70%)" },
    ],
  },
  {
    key: "sage", name: "Sage Spa", hint: "Quiet and natural for spas and wellness", dark: false,
    colors: { background: "#e3eae2", surface: "#f2f5f1", foreground: "#1f3328", muted: "#4f6355", line: "#c9d6c8" },
    accents: ["#3e6e55", "#5c6b8a", "#8a6a4e", "#6e5a7e"], display: "marcellus", caps: false, free: true,
    backgrounds: [
      { key: "plain", label: "Plain", css: "#e3eae2" },
      { key: "glow", label: "Accent glow", css: glow("var(--accent)", "#e3eae2") },
      { key: "mist", label: "Mist", css: "linear-gradient(170deg, #eef2ec 0%, #dbe4d9 100%)" },
    ],
  },
];

export const themeByKey = (k: string | undefined): Theme => THEMES.find((t) => t.key === k) ?? THEMES[0];

/** A screen's look: theme, accent, background, and how dark a picture/video backdrop is. */
export interface Look {
  theme: ThemeKey;
  /** One of the theme's accents, or "brand" for the salon's own brand color. */
  accent: string;
  /** A theme background key, or "media" for the salon's own picture or video. */
  background: string;
  mediaId?: string;
  /** 0–80: how much a picture or video is darkened (or lightened, on light themes) behind the words. */
  dim: number;
}

const HEX = /^#[0-9a-f]{6}$/i;
const UUID = /^[0-9a-f-]{36}$/;

/** Stored look, cleaned. Screens saved before themes (dark / light / brand) map onto Midnight and Linen. */
export function cleanLook(raw: unknown, legacyTheme?: unknown): Look {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const fromLegacy = legacyTheme === "light" ? "linen" : "midnight";
  const t = themeByKey(typeof r.theme === "string" ? r.theme : fromLegacy);
  const accentRaw = typeof r.accent === "string" ? r.accent.toLowerCase() : legacyTheme === "brand" ? "brand" : t.accents[0];
  const accent = accentRaw === "brand" || (HEX.test(accentRaw) && t.accents.includes(accentRaw)) ? accentRaw : t.accents[0];
  const mediaId = typeof r.mediaId === "string" && UUID.test(r.mediaId) ? r.mediaId : undefined;
  const wanted = typeof r.background === "string" ? r.background : legacyTheme === "brand" ? "glow" : "plain";
  const background = wanted === "media" && mediaId ? "media" : t.backgrounds.some((b) => b.key === wanted) ? wanted : "plain";
  const dim = typeof r.dim === "number" && Number.isFinite(r.dim) ? Math.min(80, Math.max(0, Math.round(r.dim))) : 55;
  return { theme: t.key, accent, background, ...(background === "media" ? { mediaId } : {}), dim };
}

/** Readable text on an accent color (white or near-black). */
export function onColor(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const L = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  // Whichever reads better: contrast against near-black vs. against white.
  return (L + 0.05) / 0.055 >= 1.05 / (L + 0.05) ? "#0f0f11" : "#ffffff";
}

/** CSS variables a themed screen sets on its root (the player's classes read these). */
export function themeVars(look: Look, brandAccent: string | null): Record<string, string> {
  const t = themeByKey(look.theme);
  const accent = look.accent === "brand" && brandAccent && HEX.test(brandAccent) ? brandAccent : look.accent === "brand" ? t.accents[0] : look.accent;
  return {
    "--background": t.colors.background,
    "--surface": t.colors.surface,
    "--foreground": t.colors.foreground,
    "--muted": t.colors.muted,
    "--line": t.colors.line,
    "--accent": accent,
    "--on-accent": onColor(accent),
    "--font-display": `var(--font-${t.display}), Georgia, serif`,
    colorScheme: t.dark ? "dark" : "light",
  };
}

/** The background behind everything (a theme's own; a picture or video is drawn by the player over it). */
export function backgroundCss(look: Look): string {
  const t = themeByKey(look.theme);
  return (t.backgrounds.find((b) => b.key === look.background) ?? t.backgrounds[0]).css;
}
