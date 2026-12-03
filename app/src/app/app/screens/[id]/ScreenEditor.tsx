"use client";

import { StaffPageHeader } from "@/components/StaffPageHeader";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { ScheduleRule } from "@/lib/screens/playback";
import { DEFAULT_STAGE, newSlide, SLIDE_TYPES, SLIDES, type ScreenSettings, type Slide, type SlideType } from "@/lib/screens/slides";
import { SlideFrame } from "@/components/screens/ScreenPlayer";
import SlidePhotoPicker, { type EditorMedia } from "./SlidePhotoPicker";
import { cleanLook, themeVars } from "@/lib/screens/themes";
import ThemePicker from "./ThemePicker";
import StagePicker from "./StagePicker";
import { deleteScreen, moveTv, newScreenLink, pairTv, removeTv, saveScreen, uploadScreenImage } from "../actions";

type Media = EditorMedia;
type Device = { id: string; name: string; pairedAt: string; lastSeen: string | null; slide: string | null; saved?: number | null; total?: number | null; failedMedia?: number | null };
const input = "w-full rounded-xl border border-line bg-background px-3 py-2 text-base";
const btn = "rounded-full border border-line px-3 py-1.5 text-sm hover:bg-background disabled:opacity-50";

/** Name, who can see it, touch, and the playlist of a screen. */
export default function ScreenEditor({ screen, media, stylists, devices = [], otherScreens = [], brandAccent = null, fonts = "", uploadPhotoAction }: { screen: { id: string; name: string; audience: "public" | "staff"; playlist: Slide[]; settings: ScreenSettings; link: string | null; owner?: string | null }; media: Media[]; stylists: { id: string; name: string }[]; devices?: Device[]; otherScreens?: { id: string; name: string }[]; brandAccent?: string | null; fonts?: string; uploadPhotoAction?: typeof uploadScreenImage }) {
  const router = useRouter();
  const [name, setName] = useState(screen.name);
  const [audience, setAudience] = useState(screen.audience);
  const [settings, setSettings] = useState(screen.settings);
  const [slides, setSlides] = useState<Slide[]>(screen.playlist);
  // The slide being edited (none open at first, so the list comes first).
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = slides.find((slide) => slide.id === selectedId) ?? null;
  // Close the slide editor and go back to that slide in the list.
  const doneEditing = () => {
    const id = selectedId;
    setSelectedId(null);
    if (!id) return;
    requestAnimationFrame(() => {
      const row = document.getElementById(`slide-row-${id}`);
      row?.scrollIntoView({ block: "center", behavior: "smooth" });
      row?.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
    });
  };
  const [adding, setAdding] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const hidden = audience === "public" ? slides.filter((s) => SLIDES[s.type].audience === "staff") : [];
  const update = (id: string, patch: Partial<Slide>) => setSlides((current) => current.map((s) => s.id === id ? { ...s, ...patch } : s));
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= slides.length) return;
    const next = [...slides];
    [next[i], next[j]] = [next[j], next[i]];
    setSlides(next);
  };
  const pictures = media.filter((m) => m.kind !== "video");
  const videos = media.filter((m) => m.kind === "video");
  const add = (t: SlideType) => {
    const s = newSlide(t);
    if (t === "image" && pictures[0]) s.mediaId = pictures[0].id;
    if (t === "video" && videos[0]) s.mediaId = videos[0].id;
    if (t === "message") s.title = "Holiday hours";
    setSlides([...slides, s]);
    setSelectedId(s.id);
    setAdding(false);
  };

  const save = () =>
    start(async () => {
      const r = await saveScreen(screen.id, { name, audience, settings, playlist: slides });
      setMsg(r.ok ? { ok: true, text: "Published. Active screens update within a minute." } : { ok: false, text: r.error });
      if (r.ok) router.refresh();
    });

  return (
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-4 pb-28">
      <div className="space-y-1">
        <Link href="/app/screens" className="text-sm text-muted hover:underline">‹ Screens</Link>
        <StaffPageHeader title={name || "Screen"} actions={
          <>
            <Link href={`/app/screens/${screen.id}/play`} className="staff-control" target="_blank">Open playback</Link>
            <Link href={`/app/screens/${screen.id}/remote`} className="staff-control">Remote</Link>
            <Link href="/app/screens#screen-media" className="staff-control">Media library</Link>
          </>
        } />
      </div>

      <section className="space-y-2 rounded-2xl border border-line bg-surface p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold">Playlist</h2>
          <span className="text-xs text-muted">Plays top to bottom, then repeats.</span>
        </div>
        {hidden.length > 0 && (
          <p className="rounded-lg bg-amber-100 px-3 py-2 text-sm text-amber-950 dark:bg-amber-950 dark:text-amber-100">
            {hidden.map((s) => SLIDES[s.type].label).join(", ")} {hidden.length === 1 ? "is" : "are"} staff-only and will be removed when you save a public screen.
          </p>
        )}
        {slides.length === 0 && <p className="text-sm text-muted">Empty. Add a slide below.</p>}
        <ol className="space-y-2">
          {slides.map((s, i) => {
            const info = SLIDES[s.type];
            const staffOnly = info.audience === "staff";
            return (
              <li key={s.id} id={`slide-row-${s.id}`} className={`scroll-mt-24 rounded-xl border p-3 ${audience === "public" && staffOnly ? "border-amber-400 opacity-60" : "border-line"}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="w-5 text-sm text-muted">{i + 1}.</span>
                  <button type="button" className="min-h-11 flex-1 text-left font-medium aria-pressed:underline" aria-pressed={s.id === selected?.id} aria-controls="slide-inspector" onClick={() => setSelectedId((cur) => (cur === s.id ? null : s.id))}>{s.title || info.label}{staffOnly && <span className="ml-1 text-xs text-muted">(staff)</span>}</button>
                  <button type="button" className="min-h-11 min-w-11" disabled={i === 0} aria-label="Move up" onClick={() => move(i, -1)}>↑</button>
                  <button type="button" className="min-h-11 min-w-11" disabled={i === slides.length - 1} aria-label="Move down" onClick={() => move(i, 1)}>↓</button>
                  <button type="button" className="min-h-11 min-w-11" aria-label="Remove" onClick={() => setSlides(slides.filter((_, j) => j !== i))}>×</button>
                </div>
              </li>
            );
          })}
        </ol>
        {selected && (
          <section id="slide-inspector" aria-label="Slide editor" className="space-y-3 rounded-xl border border-line p-3" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); doneEditing(); } }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">Edit {SLIDES[selected.type].label}</h3>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={btn} disabled={slides.length >= 40} onClick={() => {
                  const copy = { ...selected, id: newSlide(selected.type).id };
                  setSlides((current) => current.flatMap((slide) => slide.id === selected.id ? [slide, copy] : [slide]));
                  setSelectedId(copy.id);
                }}>Duplicate slide</button>
                <button type="button" className="staff-primary" onClick={doneEditing}>Done</button>
              </div>
            </div>
            <SlidePreview slide={selected} media={media} name={name} settings={settings} brandAccent={brandAccent} />
            <label className="flex items-center gap-2 text-sm">
              Duration (seconds)
              <input type="number" min={5} max={600} className="w-24 rounded-lg border border-line bg-background px-2 py-1" value={selected.seconds} onChange={(event) => update(selected.id, { seconds: Number(event.target.value) })} />
            </label>
            <SlideOptions slide={selected} media={media} stylists={stylists} onChange={(patch) => update(selected.id, patch)} />
            {selected.type !== "video" && (
              <>
                <SlidePhotoPicker key={selected.id} media={media} selected={selected.type === "image" ? selected.mediaId : selected.bgMediaId}
                  onSelect={(id) => update(selected.id, selected.type === "image" ? { mediaId: id } : { bgMediaId: id })} uploadPhotoAction={uploadPhotoAction} />
                <label className="flex flex-wrap items-center gap-2 text-sm">
                  Photo framing
                  <select className="rounded-lg border border-line bg-background px-2 py-1" value={selected.photoFit ?? (selected.type === "image" ? "contain" : "cover")}
                    onChange={(event) => update(selected.id, { photoFit: event.target.value === "contain" ? "contain" : "cover" })}>
                    <option value="contain">Fit whole photo</option><option value="cover">Fill and crop</option>
                  </select>
                </label>
              </>
            )}
            <button type="button" className={`${btn} w-full`} onClick={doneEditing}>Done editing</button>
            <p className="text-xs text-muted">Changes stay here until you press Publish playlist.</p>
          </section>
        )}
        {adding ? (
          <div className="rounded-xl border border-line p-3">
            <p className="text-sm font-medium">Add a slide</p>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">
              {SLIDE_TYPES.filter((t) => audience === "staff" || SLIDES[t].audience === "public").map((t) => (
                <li key={t}>
                  <button type="button" onClick={() => add(t)} disabled={slides.length >= 40 || (t === "video" && !videos.length)} className="h-full w-full rounded-lg border border-line p-2 text-left text-sm hover:border-accent disabled:opacity-40">
                    <span className="font-medium">{SLIDES[t].label}</span>
                    <span className="block text-xs text-muted">{t === "video" && !videos.length ? "Upload a video on the Screens page first." : SLIDES[t].hint}</span>
                  </button>
                </li>
              ))}
            </ul>
            <button type="button" className="mt-2 text-sm underline" onClick={() => setAdding(false)}>Cancel</button>
          </div>
        ) : (
          <button type="button" className={btn} onClick={() => setAdding(true)}>+ Add a slide</button>
        )}
      </section>

      <details className="staff-filter">
        <summary className="cursor-pointer rounded-lg p-2 font-semibold focus-visible:outline-2">Screen settings</summary>
        <div className="mt-2 space-y-3">
          <section className="space-y-3 rounded-2xl border border-line bg-surface p-4">
            <label className="block text-sm font-medium">Name<input className={`${input} mt-1`} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Front window" /></label>
            {screen.owner ? (
              <p className="rounded-xl border border-line p-3 text-sm">
                <span className="block font-semibold">{screen.owner}&rsquo;s station</span>
                <span className="block text-muted">Staff only. Shows only {screen.owner.split(" ")[0]}&rsquo;s calendar, whatever slides you add.</span>
              </p>
            ) : (
            <fieldset>
              <legend className="text-sm font-medium">Who can see it</legend>
              <div className="mt-1 grid gap-2 sm:grid-cols-2">
                {([["public", "Anyone (public)", "Window or waiting area. Opens from a private link, no sign-in. Never shows client details."], ["staff", "Staff only", "Stations, front desk, color bar. Needs a signed-in device. Can show client names."]] as const).map(([v, l, h]) => (
                  <label key={v} className={`cursor-pointer rounded-xl border p-3 text-sm ${audience === v ? "border-accent ring-1 ring-accent" : "border-line"}`}>
                    <input type="radio" name="aud" className="sr-only" checked={audience === v} onChange={() => setAudience(v)} />
                    <span className="block font-semibold">{l}</span>
                    <span className="block text-muted">{h}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            )}
            <label className="flex items-start justify-between gap-3 text-sm">
              <span><span className="font-medium">Touch screen</span><span className="block text-muted">Buttons to switch views and pause, and Client card lookup. They show only on devices with a touch screen; TVs without touch play full screen.</span></span>
              <input type="checkbox" className="mt-0.5 h-5 w-5" checked={settings.touch} onChange={(e) => setSettings({ ...settings, touch: e.target.checked })} />
            </label>
            <label className="flex items-start justify-between gap-3 text-sm">
              <span><span className="font-medium">Show salon name and clock</span><span className="block text-muted">Across the top of the screen.</span></span>
              <input type="checkbox" className="mt-0.5 h-5 w-5" checked={settings.header} onChange={(e) => setSettings({ ...settings, header: e.target.checked })} />
            </label>
            <label className="flex flex-wrap items-start justify-between gap-3 text-sm">
              <span><span className="font-medium">TV mounted on its side</span><span className="block text-muted">For a tall window sign when the TV can&rsquo;t turn its picture itself.</span></span>
              <select className="rounded-lg border border-line bg-background px-2 py-1.5" value={settings.rotate ?? 0} onChange={(e) => setSettings({ ...settings, rotate: Number(e.target.value) as 0 | 90 | 270 })}>
                <option value={0}>No (wide)</option>
                <option value={90}>Turned right</option>
                <option value={270}>Turned left</option>
              </select>
            </label>
            <label className="flex flex-wrap items-start justify-between gap-3 text-sm">
              <span><span className="font-medium">Exit PIN</span><span className="block text-muted">4–6 digits needed to unpair a TV from the TV itself. Leave blank for none.</span></span>
              <input inputMode="numeric" maxLength={6} className="w-28 rounded-lg border border-line bg-background px-2 py-1.5 text-center font-mono tracking-widest" value={settings.exitPin ?? ""} onChange={(e) => setSettings({ ...settings, exitPin: e.target.value.replace(/\D/g, "") || null })} aria-label="Exit PIN" placeholder="none" />
            </label>
          </section>

          <section className="space-y-3 rounded-2xl border border-line bg-surface p-4">
            <h2 className="font-semibold">Look</h2>
            <ThemePicker look={settings.look ?? cleanLook(null, settings.theme)} onChange={(look) => setSettings({ ...settings, look })} media={media} brandAccent={brandAccent} fonts={fonts} />
          </section>

          <section className="space-y-3 rounded-2xl border border-line bg-surface p-4">
            <h2 className="font-semibold">Layout and motion</h2>
            <StagePicker stage={settings.stage ?? DEFAULT_STAGE} onChange={(stage) => setSettings({ ...settings, stage })} />
          </section>

        </div>
      </details>

      <ScheduleSection settings={settings} otherScreens={otherScreens} onChange={setSettings} />

      <TvSection screenId={screen.id} devices={devices} otherScreens={otherScreens} onMsg={setMsg} />

      <section className="space-y-2 rounded-2xl border border-line bg-surface p-4">
        <h2 className="font-semibold">Other ways to open it</h2>
        {audience === "public" && screen.link ? (
          <>
            <p className="text-sm text-muted">Pairing (above) is easiest. You can also open this private link in any web browser. Anyone with the link can see it, so keep it to your own devices.</p>
            <p className="break-all rounded-lg bg-background p-2 font-mono text-xs">{screen.link}</p>
            <div className="flex flex-wrap gap-2">
              <button className={btn} onClick={() => navigator.clipboard?.writeText(screen.link!).then(() => setMsg({ ok: true, text: "Link copied." }), () => {})}>Copy link</button>
              <a className={btn} href={screen.link} target="_blank" rel="noreferrer">Open published screen</a>
              <button className={btn} disabled={pending} onClick={() => confirm("Make a new link? Screens using the old one will stop until you open the new link on them.") && start(async () => { const r = await newScreenLink(screen.id); setMsg(r.ok ? { ok: true, text: "New link made." } : { ok: false, text: r.error }); })}>New link</button>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm text-muted">Pairing (above) is easiest. Or sign in to Chairvana on the device and open Front desk → {name || "this screen"}; it then shows what that person&rsquo;s access allows.</p>
            <Link className={btn} href={`/app/screens/${screen.id}/play`} target="_blank">Open here</Link>
          </>
        )}
        {audience !== screen.audience && <p className="text-xs text-muted">Save first to switch the link.</p>}
      </section>

      <button className="text-sm text-red-700 underline dark:text-red-300" disabled={pending} onClick={() => confirm(`Delete ${name}? Any device showing it will stop.`) && start(async () => { const r = await deleteScreen(screen.id); if (r.ok) router.push("/app/screens"); else setMsg({ ok: false, text: r.error }); })}>
        Delete this screen
      </button>

      <div className="fixed inset-x-0 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-30 border-t border-line bg-surface p-3 md:bottom-0 md:left-40 lg:left-48">
        <div className="mx-auto flex max-w-3xl items-center justify-end gap-3">
          {msg && <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "text-sm text-muted" : "staff-error"}>{msg.text}</p>}
          <button className="staff-primary" disabled={pending} onClick={save}>{pending ? "Publishing…" : "Publish playlist"}</button>
        </div>
      </div>
    </main>
  );
}

function SlidePreview({ slide, media, name, settings, brandAccent }: { slide: Slide; media: Media[]; name: string; settings: ScreenSettings; brandAccent: string | null }) {
  const [portrait, setPortrait] = useState(false);
  const [failed, setFailed] = useState<Set<string>>(() => new Set());
  const authored = ["image", "video", "message"].includes(slide.type) || (slide.type === "specials" && !!(slide.title || slide.body));
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2" aria-label="Preview orientation">
        <button type="button" className={btn} aria-pressed={!portrait} onClick={() => setPortrait(false)}>Landscape</button>
        <button type="button" className={btn} aria-pressed={portrait} onClick={() => setPortrait(true)}>Portrait</button>
      </div>
      <div aria-label="Selected slide preview" className={`relative isolate mx-auto flex min-h-40 w-full flex-col overflow-hidden rounded-xl bg-surface p-4 text-center text-foreground ${portrait ? "aspect-[9/16] max-w-64" : "aspect-video"}`}
        style={themeVars(settings.look ?? cleanLook(null, settings.theme), brandAccent) as React.CSSProperties}>
        <SlideFrame slide={authored ? slide : { ...slide, type: "message", title: SLIDES[slide.type].label, body: "Uses live salon data when published." }} cycle={0} now={null} onBusy={() => {}} failed={failed}
          onMediaError={(url) => setFailed((current) => new Set([...current, url]))} className="overflow-auto [&_h2]:text-2xl [&_p]:text-base [&_img]:max-h-52 [&_video]:max-h-52"
          data={{
            salon: { name, logoUrl: null, accent: brandAccent, bookUrl: "", shortUrl: "", tz: "UTC", today: "" },
            stylists: [],
            media: Object.fromEntries(media.map((asset) => [asset.id, { ...asset, kind: asset.kind ?? "image" }])),
          }} />
      </div>
    </div>
  );
}

function SlideOptions({ slide, media, stylists, onChange }: { slide: Slide; media: Media[]; stylists: { id: string; name: string }[]; onChange: (p: Partial<Slide>) => void }) {
  const t = slide.type;
  const until = (
    <label className="block text-xs text-muted">
      Show until (optional)
      <input type="date" className={`${input} mt-1 text-sm`} value={slide.until ?? ""} onChange={(e) => onChange({ until: e.target.value || undefined })} />
    </label>
  );
  if (t === "message" || t === "specials") {
    return (
      <div className="mt-2 grid gap-2">
        <input className={input} value={slide.title ?? ""} maxLength={80} onChange={(e) => onChange({ title: e.target.value })} placeholder="Headline, e.g. Holiday hours" aria-label="Headline" />
        <textarea className={input} rows={3} value={slide.body ?? ""} maxLength={400} onChange={(e) => onChange({ body: e.target.value })} placeholder={"Closed Dec 24–25\nOpen Dec 26, 9 AM – 2 PM"} aria-label="Text" />
        {until}
      </div>
    );
  }
  if (t === "video") {
    return (
      <div className="mt-2 space-y-2">
        <select className={`${input} text-sm`} value={slide.mediaId ?? ""} onChange={(e) => onChange({ mediaId: e.target.value })} aria-label="Video">
          {media.filter((m) => m.kind === "video").map((m) => <option key={m.id} value={m.id}>{m.title ?? "Video"}</option>)}
        </select>
        <input className={input} value={slide.title ?? ""} maxLength={80} onChange={(e) => onChange({ title: e.target.value })} placeholder="Caption (optional)" aria-label="Caption" />
        {until}
      </div>
    );
  }
  if (t === "image") {
    return (
      <div className="mt-2 space-y-2">
        <input className={input} value={slide.title ?? ""} maxLength={80} onChange={(e) => onChange({ title: e.target.value })} placeholder="Caption (optional)" aria-label="Caption" />
        {until}
      </div>
    );
  }
  if ((t === "portfolio" || t === "today" || t === "board") && stylists.length > 1) {
    return (
      <label className="mt-2 block text-xs text-muted">
        Whose
        <select className={`${input} mt-1 text-sm`} value={slide.staffId ?? ""} onChange={(e) => onChange({ staffId: e.target.value || undefined })}>
          <option value="">Everyone</option>
          {stylists.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </label>
    );
  }
  if (t === "products") return <div className="mt-2">{until}</div>;
  return null;
}

function ago(iso: string | null): string {
  if (!iso) return "never";
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}

/** Pair a TV by the code it shows; see which TVs show this screen and whether they're on. */
function TvSection({ screenId, devices, otherScreens, onMsg }: { screenId: string; devices: Device[]; otherScreens: { id: string; name: string }[]; onMsg: (m: { ok: boolean; text: string }) => void }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [pending, start] = useTransition();
  const [now] = useState(() => Date.now());
  const online = (d: Device) => !!d.lastSeen && now - Date.parse(d.lastSeen) < 5 * 60_000;
  return (
    <section className="space-y-3 rounded-2xl border border-line bg-surface p-4">
      <h2 className="font-semibold">TVs showing this screen</h2>
      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">
        <li>On the TV (or streaming stick, tablet), open <strong className="text-foreground">chairvana.app/tv</strong> in its web browser.</li>
        <li>It shows a 6-character code. Type it here.</li>
      </ol>
      <div className="flex flex-wrap gap-2">
        <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={7} placeholder="K7M 4QX" aria-label="Code on the TV" className="w-32 rounded-xl border border-line bg-background px-3 py-2 text-center font-mono text-lg tracking-widest" />
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Name, e.g. Lobby TV" aria-label="TV name" className="min-w-0 flex-1 rounded-xl border border-line bg-background px-3 py-2" />
        <button
          className="rounded-full bg-accent px-4 py-2 font-semibold text-on-accent disabled:opacity-40"
          disabled={pending || code.replace(/[^A-Z0-9]/g, "").length !== 6}
          onClick={() => start(async () => {
            const r = await pairTv(screenId, code, name);
            onMsg(r.ok ? { ok: true, text: "Paired. The TV switches over within a few seconds." } : { ok: false, text: r.error });
            if (r.ok) {
              setCode("");
              setName("");
              router.refresh();
            }
          })}
        >
          Pair a TV
        </button>
      </div>
      {devices.length > 0 && (
        <ul className="divide-y divide-line rounded-xl border border-line">
          {devices.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
              <span>
                <span className="font-medium">{d.name}</span>
                <span className={`ml-2 rounded-full px-2 py-0.5 text-[11px] font-semibold ${online(d) ? "bg-emerald-500/20" : "bg-line"}`}>{online(d) ? "On" : "Off"}</span>
                <span className="block text-xs text-muted">Last seen {ago(d.lastSeen)}{d.slide ? ` · showing ${d.slide}` : ""}{d.total ? ` · ${d.saved ?? 0} of ${d.total} pictures saved for offline` : ""}{d.failedMedia ? ` · ${d.failedMedia} media load failures` : ""}</span>
              </span>
              <span className="flex flex-wrap gap-2">
                {otherScreens.length > 0 && (
                  <select aria-label={`Move ${d.name} to another screen`} className="rounded-lg border border-line bg-background px-2 py-1 text-sm" value="" onChange={(e) => e.target.value && start(async () => { const r = await moveTv(d.id, e.target.value); onMsg(r.ok ? { ok: true, text: `${d.name} moved.` } : { ok: false, text: r.error }); router.refresh(); })}>
                    <option value="">Move to…</option>
                    {otherScreens.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                )}
                <button className={btn} disabled={pending} onClick={() => confirm(`Remove ${d.name}? It goes back to its setup code.`) && start(async () => { await removeTv(d.id); router.refresh(); })}>Remove</button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Times of day when another screen's playlist plays here, and what to show when the salon is closed. */
function ScheduleSection({ settings, otherScreens, onChange }: { settings: ScreenSettings; otherScreens: { id: string; name: string }[]; onChange: (s: ScreenSettings) => void }) {
  const rules = settings.schedule ?? [];
  const set = (next: ScheduleRule[]) => onChange({ ...settings, schedule: next });
  const update = (i: number, p: Partial<ScheduleRule>) => set(rules.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const sel = "rounded-lg border border-line bg-background px-2 py-1.5 text-sm";
  return (
    <section className="space-y-3 rounded-2xl border border-line bg-surface p-4">
      <div>
        <h2 className="font-semibold">Schedule</h2>
        <p className="text-sm text-muted">Play another screen&rsquo;s playlist at certain times. The rest of the time this screen plays its own.</p>
      </div>
      {otherScreens.length === 0 ? (
        <p className="text-sm text-muted">Add another screen first (for example an &ldquo;After hours&rdquo; screen with just the Hours sign), then schedule it here.</p>
      ) : (
        <>
          <label className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span><span className="font-medium">When the salon is closed, show</span><span className="block text-muted">Uses your hours and holiday closures.</span></span>
            <select className={sel} value={settings.whenClosed ?? ""} onChange={(e) => onChange({ ...settings, whenClosed: e.target.value || null })}>
              <option value="">This screen&rsquo;s own playlist</option>
              {otherScreens.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </label>
          <ul className="space-y-2">
            {rules.map((r, i) => (
              <li key={r.id} className="space-y-2 rounded-xl border border-line p-3 text-sm">
                <div className="flex flex-wrap gap-1">
                  {DAY.map((d, n) => (
                    <button key={d} type="button" aria-pressed={r.days.includes(n)} onClick={() => update(i, { days: r.days.includes(n) ? r.days.filter((x) => x !== n) : [...r.days, n].sort() })} className={`rounded-full border px-2.5 py-1 ${r.days.includes(n) ? "border-accent bg-accent text-on-accent" : "border-line"}`}>{d}</button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input type="time" className={sel} value={r.from} onChange={(e) => update(i, { from: e.target.value })} aria-label="From" />
                  <span>to</span>
                  <input type="time" className={sel} value={r.to} onChange={(e) => update(i, { to: e.target.value })} aria-label="To" />
                  <span>play</span>
                  <select className={sel} value={r.screenId} onChange={(e) => update(i, { screenId: e.target.value })} aria-label="Screen to play">
                    {otherScreens.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </select>
                  <button type="button" className="ml-auto px-2" aria-label="Remove time" onClick={() => set(rules.filter((_, j) => j !== i))}>×</button>
                </div>
                {r.from > r.to && <p className="text-xs text-muted">Runs overnight into the next morning.</p>}
              </li>
            ))}
          </ul>
          <button type="button" className={btn} onClick={() => set([...rules, { id: Math.random().toString(36).slice(2, 10), days: [1, 2, 3, 4, 5, 6], from: "09:00", to: "12:00", screenId: otherScreens[0].id }])}>+ Add a time</button>
        </>
      )}
    </section>
  );
}
