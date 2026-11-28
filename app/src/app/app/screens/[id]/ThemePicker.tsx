"use client";

/* eslint-disable @next/next/no-img-element -- salon pictures */
import { backgroundCss, cleanLook, THEMES, themeByKey, themeVars, type Look, type ThemeKey } from "@/lib/screens/themes";

type Media = { id: string; url: string; title: string | null; kind?: "image" | "video" };
const chip = (on: boolean) => `rounded-xl border p-2 text-left text-sm ${on ? "border-accent ring-2 ring-accent" : "border-line"}`;

/** A small preview of a theme: its background, a card, a headline in its font and its accent. */
function Swatch({ look, brandAccent }: { look: Look; brandAccent: string | null }) {
  const t = themeByKey(look.theme);
  const vars = { ...themeVars(look, brandAccent), background: backgroundCss(look) } as React.CSSProperties;
  return (
    <div aria-hidden="true" className="flex h-20 flex-col justify-between rounded-lg p-2" style={vars}>
      <div className="rounded-md border px-2 py-1" style={{ background: "var(--surface)", borderColor: "var(--line)" }}>
        <p className={`font-display text-sm leading-tight ${t.caps ? "uppercase tracking-wide" : ""}`} style={{ color: "var(--foreground)" }}>Book online</p>
        <p className="text-[10px]" style={{ color: "var(--muted)" }}>Open 9 – 6</p>
      </div>
      <span className="h-1.5 w-10 rounded-full" style={{ background: "var(--accent)" }} />
    </div>
  );
}

/**
 * Pick a Chairvana Studio theme, then its accent (or the salon's brand color),
 * a background from the theme or the salon's own picture or video, and how
 * dark that picture is. Layout, fonts and the credit stay as designed.
 */
export default function ThemePicker({ look, onChange, media, brandAccent, fonts }: { look: Look; onChange: (l: Look) => void; media: Media[]; brandAccent: string | null; fonts: string }) {
  const t = themeByKey(look.theme);
  const set = (patch: Partial<Look>) => onChange(cleanLook({ ...look, ...patch }));
  const pickTheme = (k: ThemeKey) => onChange(cleanLook({ theme: k, background: look.background === "media" ? "media" : "plain", mediaId: look.mediaId, dim: look.dim }));
  return (
    <div className={`space-y-4 ${fonts}`}>
      <fieldset>
        <legend className="text-sm font-medium">Theme</legend>
        <p className="text-xs text-muted">Chairvana Studio designs, free with the app. Each keeps its own layout and fonts.</p>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {THEMES.map((x) => (
            <button key={x.key} type="button" onClick={() => pickTheme(x.key)} aria-pressed={look.theme === x.key} className={chip(look.theme === x.key)}>
              <Swatch look={cleanLook({ theme: x.key, accent: look.theme === x.key ? look.accent : undefined })} brandAccent={brandAccent} />
              <span className="mt-1.5 block font-semibold">{x.name}</span>
              <span className="block text-xs text-muted">{x.hint}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="text-sm font-medium">Accent color</legend>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {t.accents.map((c, i) => (
            <button key={c} type="button" onClick={() => set({ accent: c })} aria-pressed={look.accent === c} aria-label={`Accent ${i + 1}${i === 0 ? " (the theme's own)" : ""}`} className={`size-10 rounded-full border-2 ${look.accent === c ? "border-foreground" : "border-transparent"}`} style={{ background: c }} />
          ))}
          <button type="button" onClick={() => set({ accent: "brand" })} aria-pressed={look.accent === "brand"} className={`flex h-10 items-center gap-2 rounded-full border-2 px-3 text-sm ${look.accent === "brand" ? "border-foreground" : "border-line"}`}>
            <span className="size-5 rounded-full" style={{ background: brandAccent ?? "var(--accent)" }} />
            Your brand color
          </button>
        </div>
      </fieldset>

      <fieldset>
        <legend className="text-sm font-medium">Background</legend>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {t.backgrounds.map((b) => (
            <button key={b.key} type="button" onClick={() => set({ background: b.key })} aria-pressed={look.background === b.key} className={chip(look.background === b.key)}>
              <span aria-hidden="true" className="block h-10 rounded-md" style={{ ...themeVars(look, brandAccent), background: backgroundCss({ ...look, background: b.key }) } as React.CSSProperties} />
              <span className="mt-1 block">{b.label}</span>
            </button>
          ))}
          <button type="button" disabled={!media.length} onClick={() => set({ background: "media", mediaId: look.mediaId ?? media[0]?.id })} aria-pressed={look.background === "media"} className={`${chip(look.background === "media")} disabled:opacity-50`}>
            <span aria-hidden="true" className="flex h-10 items-center justify-center rounded-md border border-dashed border-line text-xs text-muted">Photo or video</span>
            <span className="mt-1 block">Your own</span>
          </button>
        </div>
        {!media.length && <p className="mt-1 text-xs text-muted">Add a photo or a short video under Pictures to use it as the background.</p>}
        {look.background === "media" && (
          <div className="mt-3 space-y-3">
            <div className="flex gap-2 overflow-x-auto pb-1">
              {media.map((m) => (
                <button key={m.id} type="button" onClick={() => set({ mediaId: m.id })} aria-pressed={look.mediaId === m.id} aria-label={m.title ?? (m.kind === "video" ? "Video" : "Picture")} className={`relative shrink-0 overflow-hidden rounded-lg border ${look.mediaId === m.id ? "border-accent ring-2 ring-accent" : "border-line"}`}>
                  {m.kind === "video" ? <video src={m.url} muted playsInline className="h-16 w-28 object-cover" /> : <img src={m.url} alt="" className="h-16 w-28 object-cover" />}
                  {m.kind === "video" && <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1 text-[10px] text-white">Video</span>}
                </button>
              ))}
            </div>
            <label className="block text-sm">
              <span className="font-medium">{t.dark ? "Darken" : "Lighten"} the background so words stay readable: {look.dim}%</span>
              <input type="range" min={0} max={80} step={5} value={look.dim} onChange={(e) => set({ dim: Number(e.target.value) })} className="mt-1 w-full" />
            </label>
          </div>
        )}
      </fieldset>
    </div>
  );
}
