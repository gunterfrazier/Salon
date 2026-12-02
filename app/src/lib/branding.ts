/** A salon's own look: logo, cover photo and accent color. */

export interface Branding {
  /** Hex like #3f6a84, or null for the Chairvana default. */
  accent: string | null;
  /** Storage paths in the salon-media bucket. */
  logoPath: string | null;
  coverPath: string | null;
  /** "badge": the logo in a tile. "free": a transparent logo shown on its own, over the cover. */
  logoStyle: "badge" | "free";
  /** Show the logo as uploaded, or all white (for dark lettering over the dark cover). */
  logoTint: "original" | "white";
  /**
   * The logo is a PNG with a transparent background (checked at upload). Only
   * then does it replace the Chairvana logo beside the name on the salon page.
   */
  logoTransparent: boolean;
  /** The part of the cover photo to keep in view on phones, in percent from the left and top. */
  coverFocus: { x: number; y: number };
}

export const EMPTY_BRANDING: Branding = { accent: null, logoPath: null, coverPath: null, logoStyle: "badge", logoTint: "original", logoTransparent: false, coverFocus: { x: 50, y: 40 } };

const pct = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.round(Math.min(100, Math.max(0, v))) : d);

/** CSS object-position for the cover, from its focal point. */
export const coverPosition = (b: Pick<Branding, "coverFocus">) => `${b.coverFocus.x}% ${b.coverFocus.y}%`;

/** CSS filter that turns a transparent logo white (keeps its shape, drops its colors). */
export const WHITE_LOGO = "brightness(0) invert(1)";

const HEX = /^#[0-9a-f]{6}$/i;

export function branding(stored: unknown): Branding {
  const b = (stored ?? {}) as Partial<Branding>;
  const path = (p: unknown) => (typeof p === "string" && /^[0-9a-f-]{36}\/[\w./-]{1,120}$/.test(p) ? p : null);
  const logoPath = path(b.logoPath);
  const logoStyle = b.logoStyle === "free" ? "free" : "badge";
  return {
    accent: typeof b.accent === "string" && HEX.test(b.accent) ? b.accent.toLowerCase() : null,
    logoPath,
    coverPath: path(b.coverPath),
    logoStyle,
    logoTint: b.logoTint === "white" ? "white" : "original",
    // Logos from before the check: a PNG already shown on its own counts.
    logoTransparent: !!logoPath && /\.png$/i.test(logoPath) && (typeof b.logoTransparent === "boolean" ? b.logoTransparent : logoStyle === "free"),
    coverFocus: { x: pct(b.coverFocus?.x, 50), y: pct(b.coverFocus?.y, 40) },
  };
}

function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** Text color that reads best on the accent: white or obsidian. */
export function onAccent(accent: string): string {
  return contrast(accent, "#ffffff") >= contrast(accent, "#0f0f11") ? "#ffffff" : "#0f0f11";
}

/** Inline CSS variables that re-color a salon's pages, or nothing for the default. */
export function accentStyle(b: Pick<Branding, "accent">): Record<string, string> | undefined {
  if (!b.accent) return undefined;
  return { "--accent": b.accent, "--on-accent": onAccent(b.accent) };
}

/** Suggested accents that suit salon brands (all readable with white or dark text). */
export const ACCENT_PRESETS = [
  ["Mist water", "#3f6a84"],
  ["Rose gold", "#b76e79"],
  ["Plum", "#6b3a5b"],
  ["Sage", "#5f7a61"],
  ["Terracotta", "#b5543a"],
  ["Champagne", "#c8a96a"],
  ["Ocean", "#1f5f8b"],
  ["Obsidian", "#141417"],
] as const;

/**
 * Whether PNG bytes can hold a transparent background: an alpha channel
 * (gray+alpha or RGBA) or a transparency chunk before the image data.
 */
export function pngCanBeTransparent(bytes: Uint8Array): boolean {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (bytes.length < 33 || sig.some((v, i) => bytes[i] !== v)) return false;
  const colorType = bytes[25];
  if (colorType === 4 || colorType === 6) return true;
  // Walk the chunks looking for tRNS before IDAT.
  let i = 8;
  while (i + 8 <= bytes.length) {
    const len = ((bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3]) >>> 0;
    const type = String.fromCharCode(bytes[i + 4], bytes[i + 5], bytes[i + 6], bytes[i + 7]);
    if (type === "tRNS") return true;
    if (type === "IDAT" || type === "IEND") return false;
    i += 12 + len;
  }
  return false;
}
