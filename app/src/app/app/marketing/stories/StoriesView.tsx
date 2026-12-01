"use client";

import { useState, useTransition } from "react";
import { shrinkImage } from "@/lib/ui/resize";
import type { StoryState } from "@/lib/portfolio/rules";
import { saveStory, setPublished, uploadStoryPhoto, withdrawConsent, type StoryForm } from "./actions";

interface Story {
  id: string; slug: string; title: string; subtitle: string; staffId: string; serviceId: string;
  goal: string; approach: string; aftercare: string;
  beforePath: string | null; afterPath: string; beforeUrl: string | null; afterUrl: string | null;
  productIds: string[]; consentAt: string | null; consentNote: string; state: StoryState;
}
type Option = { id: string; name: string };
type Photo = { path: string; url: string; caption: string };

const input = "w-full rounded-lg border border-line bg-background px-3 py-2.5 text-base";
const btn = "rounded-lg border border-line px-3 py-2 text-sm font-semibold hover:bg-background disabled:opacity-60";
const primary = "rounded-lg bg-foreground px-4 py-2.5 font-semibold text-background disabled:opacity-60";
const STATE: Record<StoryState, string> = { draft: "Draft", published: "On your website", withdrawn: "Client withdrew OK" };

const blank: StoryForm = { id: null, title: "", subtitle: "", goal: "", approach: "", aftercare: "", staffId: "", serviceId: "", productIds: [], beforePath: null, afterPath: null, consent: false, consentNote: "" };

export default function StoriesView({ salonSlug, stories, staff, services, products, gallery }: {
  salonSlug: string | null; stories: Story[]; staff: Option[]; services: Option[]; products: Option[]; gallery: Photo[];
}) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [form, setForm] = useState<StoryForm | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const existing = form?.id ? stories.find((s) => s.id === form.id) ?? null : null;
  const url = (p: string | null) => (p ? urls[p] ?? gallery.find((g) => g.path === p)?.url ?? (existing && p === existing.beforePath ? existing.beforeUrl : existing && p === existing.afterPath ? existing.afterUrl : null) : null);
  const run = (f: () => Promise<{ ok: boolean; error?: string; message?: string }>, after?: () => void) => start(async () => {
    const r = await f();
    setMsg(r.ok ? (r.message ?? "Done.") : (r.error ?? "Something went wrong."));
    if (r.ok) after?.();
  });

  const photoPicker = (which: "beforePath" | "afterPath", label: string) => (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold">{label}</legend>
      {form?.[which] && url(form[which]) && (
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- the salon's own photo */}
          <img src={url(form[which])!} alt="" className="size-24 rounded-xl object-cover" />
          <button type="button" onClick={() => setForm({ ...form, [which]: null })} className="text-sm underline">Remove</button>
        </div>
      )}
      <input type="file" accept="image/jpeg,image/png,image/webp" aria-label={`Upload ${label.toLowerCase()}`} disabled={pending} className="block w-full text-sm"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file || !form) return;
          start(async () => {
            const f = new FormData();
            const small = await shrinkImage(file, 1800);
            f.set("file", small);
            const r = await uploadStoryPhoto(f);
            if (!r.ok) { setMsg(r.error); return; }
            setUrls((u) => ({ ...u, [r.path]: URL.createObjectURL(small) }));
            setForm((cur) => (cur ? { ...cur, [which]: r.path } : cur));
          });
        }} />
      {gallery.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm underline">Or pick from your portfolio photos</summary>
          <ul className="mt-2 grid grid-cols-4 gap-2 sm:grid-cols-6">
            {gallery.map((g) => (
              <li key={g.path}>
                <button type="button" onClick={() => setForm(form ? { ...form, [which]: g.path } : form)} aria-pressed={form?.[which] === g.path} aria-label={g.caption || "Portfolio photo"}
                  className={`block overflow-hidden rounded-lg ${form?.[which] === g.path ? "ring-2 ring-foreground" : ""}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- the salon's own photo */}
                  <img src={g.url} alt="" className="aspect-square w-full object-cover" loading="lazy" />
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </fieldset>
  );

  if (form) {
    const set = (k: keyof StoryForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });
    return (
      <form onSubmit={(e) => { e.preventDefault(); run(() => saveStory(form), () => setForm(null)); }} className="space-y-4 rounded-2xl border border-line bg-surface p-4">
        <h2 className="text-lg font-semibold">{form.id ? "Edit look" : "New look"}</h2>
        <label className="block space-y-1 text-sm"><span className="font-semibold">Title</span><input required value={form.title} onChange={set("title")} maxLength={100} placeholder="Dimensional brunette gloss" className={input} /></label>
        <label className="block space-y-1 text-sm"><span className="font-semibold">One line about it</span><input value={form.subtitle} onChange={set("subtitle")} maxLength={160} placeholder="A softer grow-out and more shine" className={input} /></label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1 text-sm"><span className="font-semibold">Stylist</span>
            <select value={form.staffId} onChange={set("staffId")} className={input}><option value="">The salon</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          </label>
          <label className="block space-y-1 text-sm"><span className="font-semibold">Service to book</span>
            <select value={form.serviceId} onChange={set("serviceId")} className={input}><option value="">None</option>{services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          </label>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {photoPicker("beforePath", "Before photo (optional)")}
          {photoPicker("afterPath", "After photo")}
        </div>
        <label className="block space-y-1 text-sm"><span className="font-semibold">The goal</span><textarea value={form.goal} onChange={set("goal")} rows={2} maxLength={600} className={input} /></label>
        <label className="block space-y-1 text-sm"><span className="font-semibold">The approach</span><textarea value={form.approach} onChange={set("approach")} rows={3} maxLength={1200} className={input} /></label>
        <label className="block space-y-1 text-sm"><span className="font-semibold">At home</span><textarea value={form.aftercare} onChange={set("aftercare")} rows={2} maxLength={600} placeholder="Color-safe wash and a light finishing serum" className={input} /></label>
        {products.length > 0 && (
          <fieldset className="space-y-1">
            <legend className="text-sm font-semibold">Products used (from your online shop)</legend>
            <div className="flex flex-wrap gap-2">
              {products.map((p) => {
                const on = form.productIds.includes(p.id);
                return <button type="button" key={p.id} aria-pressed={on} onClick={() => setForm({ ...form, productIds: on ? form.productIds.filter((x) => x !== p.id) : [...form.productIds, p.id] })}
                  className={`rounded-full border px-3 py-1 text-sm ${on ? "border-foreground font-semibold" : "border-line"}`}>{p.name}</button>;
              })}
            </div>
          </fieldset>
        )}
        <fieldset className="space-y-2 rounded-xl border border-line p-3">
          <legend className="px-1 text-sm font-semibold">Client&apos;s OK</legend>
          {existing?.consentAt ? (
            <p className="text-sm">Recorded {new Date(existing.consentAt).toLocaleDateString()}{existing.consentNote ? `: ${existing.consentNote}` : ""}.</p>
          ) : (
            <>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" checked={form.consent} onChange={(e) => setForm({ ...form, consent: e.target.checked })} className="mt-0.5 size-5" />
                The client agreed, in writing, to these photos being shown on the salon&apos;s website and social media.
              </label>
              <input value={form.consentNote} onChange={set("consentNote")} maxLength={300} placeholder="How it was recorded, e.g. signed photo release form, Dec 1" aria-label="How the OK was recorded" className={input} />
            </>
          )}
        </fieldset>
        {msg && <p role="status" className="text-sm font-semibold">{msg}</p>}
        <div className="flex gap-2">
          <button disabled={pending} className={primary}>{pending ? "Saving…" : "Save"}</button>
          <button type="button" onClick={() => setForm(null)} className={btn}>Cancel</button>
        </div>
      </form>
    );
  }

  return (
    <div className="space-y-4">
      <button onClick={() => { setForm({ ...blank }); setMsg(null); }} className={primary}>New look</button>
      {stories.length === 0 ? <p className="rounded-xl border border-line bg-surface p-4 text-sm text-muted">No looks yet.</p> : (
        <ul className="space-y-3">
          {stories.map((s) => (
            <li key={s.id} className="flex gap-3 rounded-2xl border border-line bg-surface p-3">
              {s.afterUrl && s.state !== "withdrawn"
                // eslint-disable-next-line @next/next/no-img-element -- the salon's own photo
                ? <img src={s.afterUrl} alt="" className="size-20 shrink-0 rounded-xl object-cover" />
                : <span aria-hidden className="size-20 shrink-0 rounded-xl bg-background" />}
              <div className="min-w-0 flex-1 space-y-1">
                <p className="font-semibold">{s.title}</p>
                <p className="text-sm text-muted">{STATE[s.state]}{s.state === "draft" && !s.consentAt ? " · needs the client's OK" : ""}</p>
                <div className="flex flex-wrap gap-2">
                  {s.state !== "withdrawn" && <button disabled={pending} onClick={() => { setForm({ id: s.id, title: s.title, subtitle: s.subtitle, goal: s.goal, approach: s.approach, aftercare: s.aftercare, staffId: s.staffId, serviceId: s.serviceId, productIds: s.productIds, beforePath: s.beforePath, afterPath: s.afterPath, consent: !!s.consentAt, consentNote: "" }); setMsg(null); }} className={btn}>Edit</button>}
                  {s.state === "draft" && <button disabled={pending} onClick={() => run(() => setPublished(s.id, true))} className={btn}>Publish</button>}
                  {s.state === "published" && <button disabled={pending} onClick={() => run(() => setPublished(s.id, false))} className={btn}>Unpublish</button>}
                  {s.state === "published" && salonSlug && <a href={`/s/${salonSlug}/looks/${s.slug}`} target="_blank" rel="noreferrer" className="self-center text-sm underline">View</a>}
                  {s.state !== "withdrawn" && s.consentAt && (
                    <button disabled={pending} onClick={() => { const why = prompt("The client withdrew their OK? This takes the look down for good and deletes its photos. Add a note (optional):"); if (why !== null) run(() => withdrawConsent(s.id, why)); }} className="text-sm underline">Client withdrew OK</button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {msg && <p role="status" className="text-sm font-semibold">{msg}</p>}
    </div>
  );
}
