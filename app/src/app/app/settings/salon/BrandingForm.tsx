"use client";

import { PhonePreview } from "@/components/PhonePreview";
/* eslint-disable @next/next/no-img-element -- user photos from storage */
import { useRef, useState, useTransition } from "react";
import { SalonLogo } from "@/components/SalonLogo";
import { StaffDialog } from "@/components/StaffDialog";
import { ACCENT_PRESETS, onAccent } from "@/lib/branding";
import { shrinkImage, shrinkLogo } from "@/lib/ui/resize";
import { deletePhoto, removeBrandImage, setAccent, setLogoLook, uploadSalonImage, setCoverFocus } from "./branding-actions";

type Photo = { id: string; url: string; caption: string | null; staff: string | null };
const btn = "rounded-full border border-line px-3 py-1.5 text-sm hover:bg-background disabled:opacity-50";

export default function BrandingForm({ name, accent, logoUrl, coverUrl, photos, stylists, logoStyle = "badge", logoTint = "original", coverFocus = { x: 50, y: 40 } }: { name: string; accent: string | null; logoUrl: string | null; coverUrl: string | null; photos: Photo[]; stylists: { id: string; name: string }[]; logoStyle?: "badge" | "free"; logoTint?: "original" | "white"; coverFocus?: { x: number; y: number } }) {
  const [focus, setFocus] = useState(coverFocus);
  const [savedFocus, setSavedFocus] = useState(coverFocus);
  const [editingCover, setEditingCover] = useState(false);
  const [color, setColor] = useState(accent ?? "#3f6a84");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const look = { logoStyle, logoTint };
  const setLook = (style: "badge" | "free", tint: "original" | "white") =>
    start(async () => {
      const r = await setLogoLook(style, tint);
      setMsg(r.ok ? { ok: true, text: "Logo look saved." } : { ok: false, text: r.error });
    });

  const upload = (kind: "logo" | "cover" | "photo", file: File, extra: Record<string, string> = {}) =>
    start(async () => {
      setMsg(null);
      try {
        const f = new FormData();
        f.set("kind", kind);
        let transparent = false;
        if (kind === "logo") {
          // Keep a transparent background (PNG); it then shows on its own over the cover.
          const logo = await shrinkLogo(file);
          transparent = logo.transparent;
          f.set("file", logo.file);
          f.set("transparent", logo.transparent ? "1" : "0");
        } else {
          f.set("file", await shrinkImage(file, 1800));
        }
        for (const [k, v] of Object.entries(extra)) f.set(k, v);
        const r = await uploadSalonImage(f);
        setMsg(r.ok ? { ok: true, text: kind === "logo" ? (transparent ? "Logo saved. It has a transparent background, so it shows on its own over your cover and beside your name on your salon page." : "Logo saved. It shows in a tile. Your salon page shows the Chairvana logo beside your name until you upload a PNG with a transparent background.") : "Saved." } : { ok: false, text: r.error });
      } catch {
        setMsg({ ok: false, text: "Couldn't read that picture." });
      }
    });

  return (
    <section className="mx-auto max-w-2xl space-y-5 px-4 pb-10">
      <div>
        <h2 className="font-display text-2xl">Look &amp; photos</h2>
        <p className="text-sm text-muted">Your logo, cover photo and color on your salon page and online booking.</p>
      </div>

      <details className="rounded-2xl border border-line bg-surface p-4">
        <summary className="cursor-pointer font-semibold">Phone booking preview</summary>
        <p className="mt-1 text-sm text-muted">Shows your color and photo crop before you save them.</p>
        <div className="mt-3"><PhonePreview accent={color} focus={focus} /></div>
      </details>

      {/* Preview */}
      <div className="overflow-hidden rounded-2xl border border-line">
        <div className="relative h-36 bg-[#0f0f11]">
          {coverUrl && <img src={coverUrl} alt="" className="absolute inset-0 size-full object-cover" />}
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 to-black/10" />
          <div className="absolute bottom-3 left-4 flex items-end gap-3">
            <SalonLogo url={logoUrl} name={name} look={look} tileClass="size-14 rounded-xl border border-white/20 bg-[#17171b] font-display text-xl text-[#f5efe6]" freeClass="h-14 w-auto max-w-[40%]" />
            <span className="font-display text-2xl text-[#f5efe6]">{name}</span>
          </div>
        </div>
        <div className="flex items-center gap-2 bg-surface p-3">
          <span className="rounded-full px-4 py-2 text-sm font-semibold" style={{ background: color, color: onAccent(color) }}>Book now</span>
          <span className="text-xs text-muted">Buttons and highlights use your color.</span>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Picker label="Logo" preview={logoUrl} hint="Use a PNG with a transparent background: it shows on its own over your cover and beside your name on your salon page (otherwise the Chairvana logo shows there). Square works best for a tile." has={!!logoUrl} pending={pending} onPick={(f) => upload("logo", f)} onRemove={() => start(async () => void (await removeBrandImage("logo")))} />
        <Picker label="Cover photo" hint="Wide photo of your space or your work. Use Edit to choose the part that stays in view." has={!!coverUrl} preview={coverUrl} previewPosition={`${savedFocus.x}% ${savedFocus.y}%`} pending={pending} onPick={(f) => upload("cover", f)} onEdit={() => { setFocus(savedFocus); setEditingCover(true); }} onRemove={() => start(async () => void (await removeBrandImage("cover")))} />
      </div>

      {coverUrl && editingCover && (
        <StaffDialog title="Edit cover photo" onClose={() => { setFocus(savedFocus); setEditingCover(false); }}>
          <div className="space-y-4">
            <p className="text-sm text-muted">
              Your cover is cropped to fit each screen. Tap the part that should always stay in view, like a face or your work, or use the sliders.
            </p>
            <button type="button" aria-label="Your cover photo: tap to set the part to keep in view" className="relative block w-full cursor-crosshair overflow-hidden rounded-xl border border-line"
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                setFocus({ x: Math.round(((e.clientX - r.left) / r.width) * 100), y: Math.round(((e.clientY - r.top) / r.height) * 100) });
              }}>
              <img src={coverUrl} alt="" className="block w-full" />
              <span aria-hidden="true" className="absolute size-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-black/30 shadow" style={{ left: `${focus.x}%`, top: `${focus.y}%` }} />
            </button>
            <div className="flex flex-wrap items-end gap-4" aria-hidden="true">
              <figure className="space-y-1">
                <div className="relative h-48 w-24 overflow-hidden rounded-[1.25rem] border-4 border-[#0f0f11] bg-[#2c182d]">
                  <img src={coverUrl} alt="" className="absolute inset-0 size-full object-cover" style={{ objectPosition: `${focus.x}% ${focus.y}%` }} />
                  <span className="absolute inset-x-2 bottom-2 h-12 rounded-xl bg-[#2d2330]/90" />
                </div>
                <figcaption className="text-center text-xs text-muted">Phone</figcaption>
              </figure>
              <figure className="min-w-48 flex-1 space-y-1">
                <div className="relative h-20 overflow-hidden rounded-lg border-4 border-[#0f0f11] bg-[#2c182d]">
                  <img src={coverUrl} alt="" className="absolute inset-0 size-full object-cover" style={{ objectPosition: `${focus.x}% ${focus.y}%` }} />
                </div>
                <figcaption className="text-center text-xs text-muted">Computer</figcaption>
              </figure>
            </div>
            <label className="block text-sm font-medium">
              Left to right
              <span className="block text-xs font-normal text-muted">Moves what phones show (they see a tall slice).</span>
              <input type="range" min={0} max={100} value={focus.x} onChange={(e) => setFocus({ ...focus, x: Number(e.target.value) })} className="mt-1 block w-full" />
            </label>
            <label className="block text-sm font-medium">
              Top to bottom
              <span className="block text-xs font-normal text-muted">Moves what computers and tablets show (they see a wide strip).</span>
              <input type="range" min={0} max={100} value={focus.y} onChange={(e) => setFocus({ ...focus, y: Number(e.target.value) })} className="mt-1 block w-full" />
            </label>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="staff-primary" disabled={pending} onClick={() => start(async () => {
                const r = await setCoverFocus(focus.x, focus.y);
                if (r.ok) {
                  setSavedFocus(focus);
                  setEditingCover(false);
                }
                setMsg(r.ok ? { ok: true, text: "Cover photo saved." } : { ok: false, text: r.error });
              })}>{pending ? "Saving…" : "Save"}</button>
              <button type="button" className={btn} onClick={() => { setFocus(savedFocus); setEditingCover(false); }}>Cancel</button>
            </div>
          </div>
        </StaffDialog>
      )}

      {logoUrl && (
        <fieldset className="space-y-2 rounded-2xl border border-line bg-surface p-4">
          <legend className="sr-only">How the logo shows</legend>
          <p className="font-semibold">How the logo shows</p>
          <div className="flex flex-wrap gap-2">
            {([["badge", "In a tile"], ["free", "On its own (transparent logos)"]] as const).map(([k, label]) => (
              <button key={k} type="button" aria-pressed={logoStyle === k} disabled={pending} onClick={() => setLook(k, logoTint)} className={`rounded-full border px-3 py-1.5 text-sm disabled:opacity-50 ${logoStyle === k ? "border-foreground bg-foreground text-background" : "border-line"}`}>
                {label}
              </button>
            ))}
          </div>
          {logoStyle === "free" && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={logoTint === "white"} disabled={pending} onChange={(e) => setLook("free", e.target.checked ? "white" : "original")} />
              Make it white (for dark lettering that&rsquo;s hard to see on the cover)
            </label>
          )}
          <p className="text-xs text-muted">&ldquo;On its own&rdquo; only looks right when the logo&rsquo;s background is transparent; otherwise its box shows over the photo.</p>
        </fieldset>
      )}

      <div className="space-y-2 rounded-2xl border border-line bg-surface p-4">
        <p className="font-semibold">Accent color</p>
        <div className="flex flex-wrap gap-2">
          {ACCENT_PRESETS.map(([label, hex]) => (
            <button key={hex} type="button" aria-label={label} aria-pressed={color === hex} onClick={() => setColor(hex)} className={`size-10 rounded-full border-2 ${color === hex ? "border-foreground" : "border-transparent"}`} style={{ background: hex }} title={label} />
          ))}
          <label className="flex items-center gap-2 text-sm">
            <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="size-10 cursor-pointer rounded-full border border-line bg-transparent" aria-label="Custom color" />
            Custom
          </label>
        </div>
        <div className="flex gap-2">
          <button className="rounded-full bg-foreground px-4 py-2 text-sm font-semibold text-background disabled:opacity-50" disabled={pending} onClick={() => start(async () => { const r = await setAccent(color); setMsg(r.ok ? { ok: true, text: "Color saved." } : { ok: false, text: r.error }); })}>Save color</button>
          {accent && <button className={btn} disabled={pending} onClick={() => start(async () => { await setAccent(null); setMsg({ ok: true, text: "Back to the Chairvana color." }); })}>Use default</button>}
        </div>
      </div>

      <Portfolio photos={photos} stylists={stylists} pending={pending} onUpload={(f, extra) => upload("photo", f, extra)} onDelete={(id) => start(async () => void (await deletePhoto(id)))} />

      {msg && <p role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "" : "font-semibold text-red-700 dark:text-red-300"}`}>{msg.text}</p>}
    </section>
  );
}

function Picker({ label, hint, has, preview, previewPosition, pending, onPick, onEdit, onRemove }: { label: string; hint: string; has: boolean; preview?: string | null; previewPosition?: string; pending: boolean; onPick: (f: File) => void; onEdit?: () => void; onRemove: () => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="rounded-2xl border border-line bg-surface p-4">
      <p className="font-semibold">{label}</p>
      <p className="text-xs text-muted">{hint}</p>
      {has && preview && (
        <div className="mt-2 h-24 overflow-hidden rounded-xl border border-line bg-[#2c182d]">
          <img src={preview} alt={`Your ${label.toLowerCase()}`} className={`size-full ${onEdit ? "object-cover" : "object-contain p-2"}`} style={previewPosition ? { objectPosition: previewPosition } : undefined} />
        </div>
      )}
      <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onPick(f); e.target.value = ""; }} />
      <div className="mt-2 flex gap-2">
        <button className={btn} disabled={pending} onClick={() => ref.current?.click()}>{has ? "Change" : "Upload"}</button>
        {has && onEdit && <button className={btn} disabled={pending} onClick={onEdit}>Edit</button>}
        {has && <button className={btn} disabled={pending} onClick={onRemove}>Remove</button>}
      </div>
    </div>
  );
}

function Portfolio({ photos, stylists, pending, onUpload, onDelete }: { photos: Photo[]; stylists: { id: string; name: string }[]; pending: boolean; onUpload: (f: File, extra: Record<string, string>) => void; onDelete: (id: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [caption, setCaption] = useState("");
  const [staffId, setStaffId] = useState("");
  return (
    <div className="space-y-3 rounded-2xl border border-line bg-surface p-4">
      <div>
        <p className="font-semibold">Portfolio</p>
        <p className="text-xs text-muted">Your best work, shown on your salon page. Only post photos clients agreed to share.</p>
      </div>
      <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
        <input className="rounded-xl border border-line bg-background px-3 py-2 text-base" placeholder="Caption (optional), e.g. Copper balayage" value={caption} onChange={(e) => setCaption(e.target.value)} />
        {stylists.length > 1 && (
          <select className="rounded-xl border border-line bg-background px-3 py-2" value={staffId} onChange={(e) => setStaffId(e.target.value)} aria-label="Stylist">
            <option value="">Any stylist</option>
            {stylists.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        )}
        <button className="rounded-full bg-foreground px-4 py-2 text-sm font-semibold text-background disabled:opacity-50" disabled={pending} onClick={() => ref.current?.click()}>{pending ? "Uploading…" : "+ Add photos"}</button>
      </div>
      <input
        ref={ref}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        className="hidden"
        onChange={(e) => {
          for (const f of Array.from(e.target.files ?? []).slice(0, 10)) onUpload(f, { caption, staffId });
          setCaption("");
          e.target.value = "";
        }}
      />
      {photos.length > 0 ? (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {photos.map((p) => (
            <li key={p.id} className="group relative overflow-hidden rounded-xl">
              <img src={p.url} alt={p.caption ?? "Portfolio photo"} className="aspect-square w-full object-cover" loading="lazy" />
              {p.caption && <span className="absolute inset-x-0 bottom-0 truncate bg-black/55 px-2 py-1 text-[11px] text-white">{p.caption}</span>}
              <button className="absolute right-1 top-1 flex size-7 items-center justify-center rounded-full bg-black/60 text-white" aria-label="Delete photo" disabled={pending} onClick={() => { if (confirm("Delete this photo?")) onDelete(p.id); }}>×</button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">No photos yet.</p>
      )}
    </div>
  );
}
