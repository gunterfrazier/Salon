"use client";

/* eslint-disable @next/next/no-img-element -- screen pictures */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";
import { TEMPLATES } from "@/lib/screens/slides";
import { SCREEN_PHOTO_ACCEPT, SCREEN_PHOTO_LIMIT, screenPhotoExtension } from "@/lib/screens/photo-upload";
import { shrinkImage } from "@/lib/ui/resize";
import { createScreen, deleteScreenImage, finishVideoUpload, startVideoUpload, uploadScreenImage } from "./actions";

type ScreenRow = { id: string; name: string; audience: "public" | "staff"; link: string | null; slides: number; touch: boolean; tvs?: { total: number; on: number } };
type Media = { id: string; url: string; title: string | null; source: "upload" | "studio" | "brand"; kind?: "image" | "video" };

type PhotoJob = {
  id: string;
  file: File | null;
  name: string;
  source: "upload" | "brand";
  status: "queued" | "preparing" | "uploading" | "uploaded" | "failed";
  error?: string;
};

type QueuedPhoto = PhotoJob & { file: File };

const card = "rounded-2xl border border-line bg-surface p-4";
const btn = "rounded-full border border-line px-3 py-1.5 text-sm hover:bg-background disabled:opacity-50";

const SOURCE: Record<Media["source"], string> = { upload: "Upload", studio: "Graphics studio", brand: "Brand material" };

/** All the salon's screens, ready-made screen types, and pictures for screens. */
export default function ScreensView({ screens, media, photoUploadAction = uploadScreenImage }: { screens: ScreenRow[]; media: Media[]; photoUploadAction?: typeof uploadScreenImage }) {
  const helpId = useId();
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [jobs, setJobs] = useState<PhotoJob[]>([]);
  const uploadQueue = useRef<QueuedPhoto[]>([]);
  const processing = useRef(false);
  const [pending, start] = useTransition();

  const add = (key: string) =>
    start(async () => {
      const r = await createScreen(key, "");
      if (r.ok) router.push(`/app/screens/${r.id}`);
      else setMsg(r.error);
    });

  function updateJob(id: string, patch: Partial<PhotoJob>) {
    setJobs((current) => current.map((job) => job.id === id ? { ...job, ...patch } : job));
  }

  async function drainUploads() {
    if (processing.current) return;
    processing.current = true;
    let changed = false;
    try {
      for (let job = uploadQueue.current.shift(); job; job = uploadQueue.current.shift()) {
        const { id, file, source } = job;
        const fail = (error: string) => updateJob(id, { status: "failed", error });
        if (file.type && !screenPhotoExtension(file.type)) {
          fail("Use a JPG, PNG or WebP picture.");
          continue;
        }
        updateJob(id, { status: "preparing" });
        let picture: File;
        try {
          picture = await shrinkImage(file, 1920, 0.88);
          if (picture.size > SCREEN_PHOTO_LIMIT) picture = await shrinkImage(file, 1440, 0.8);
        } catch {
          fail("Couldn't open this picture. Export it again or choose a replacement.");
          continue;
        }
        if (picture.size > SCREEN_PHOTO_LIMIT) {
          fail("The prepared picture is larger than 3.5 MB. Choose a smaller image.");
          continue;
        }
        updateJob(id, { status: "uploading" });
        const form = new FormData();
        form.set("file", picture);
        form.set("source", source);
        form.set("title", file.name.replace(/\.[^.]+$/, "").slice(0, 80));
        form.set("uploadId", id);
        try {
          const result = await photoUploadAction(form);
          if (!result.ok) {
            fail(result.error);
            continue;
          }
          changed = true;
          updateJob(id, { status: "uploaded", file: null });
        } catch {
          fail("Couldn't finish uploading. Check your connection and retry.");
        }
      }
    } finally {
      processing.current = false;
      if (changed) router.refresh();
    }
  }

  function enqueuePhotos(files: File[], source: PhotoJob["source"]) {
    const batch = files.map((file): QueuedPhoto => ({ id: crypto.randomUUID(), file, name: file.name, source, status: "queued" }));
    setJobs((current) => [...current, ...batch]);
    uploadQueue.current.push(...batch);
    void drainUploads();
  }

  function retryPhoto(job: PhotoJob, replacement?: File) {
    // A replacement is a different asset. Keep the original ID only for an exact retry.
    const file = replacement ?? job.file;
    if (!file) return;
    const queued: QueuedPhoto = { ...job, id: replacement ? crypto.randomUUID() : job.id, file, name: file.name, status: "queued", error: undefined };
    updateJob(job.id, queued);
    uploadQueue.current.push(queued);
    void drainUploads();
  }

  const uploadVideo = (file: File) =>
    start(async () => {
      const s = await startVideoUpload(file.type, file.size);
      if (!s.ok) return setMsg(s.error);
      setMsg("Uploading video…");
      const put = await fetch(s.url, { method: "PUT", body: file, headers: { "content-type": file.type } }).catch(() => null);
      if (!put?.ok) return setMsg("The upload didn't finish. Check the connection and try again.");
      const r = await finishVideoUpload(s.path, file.name.replace(/\.[^.]+$/, ""));
      setMsg(r.ok ? "Video added. Use it in a screen with a Video slide." : r.error);
    });

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setMsg("Link copied. Open it in the TV's web browser.");
    } catch {
      setMsg(text);
    }
  };

  return (
    <main className="mx-auto max-w-4xl space-y-5 px-4 py-4">
      <header>
        <h1 className="font-display text-3xl">Screens</h1>
        <p className="text-sm text-muted">TVs, tablets and smart boards around the salon, each with its own playlist. To put one on a TV, open <strong>chairvana.app/tv</strong> on the TV and pair it from the screen&rsquo;s page. Public screens never show client details.</p>
      </header>
      {msg && <p role="status" className="rounded-xl border border-line bg-surface p-3 text-sm">{msg}</p>}

      <section className="space-y-2">
        <h2 className="font-semibold">Your screens</h2>
        {screens.length === 0 && <p className="text-sm text-muted">No screens yet. Add one below.</p>}
        <ul className="grid gap-3 sm:grid-cols-2">
          {screens.map((s) => (
            <li key={s.id} className={card}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">{s.name}</p>
                  <p className="text-xs text-muted">
                    {s.audience === "public" ? "Public" : "Staff only"} · {s.slides} slide{s.slides === 1 ? "" : "s"}{s.touch ? " · touch" : ""}
                  </p>
                  {s.tvs && s.tvs.total > 0 && (
                    <p className={`text-xs ${s.tvs.on < s.tvs.total ? "font-semibold text-amber-700 dark:text-amber-300" : "text-muted"}`}>
                      {s.tvs.on} of {s.tvs.total} TV{s.tvs.total === 1 ? "" : "s"} on{s.tvs.on < s.tvs.total ? ": check the one that's off" : ""}
                    </p>
                  )}
                  {s.slides === 0 && <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">Empty playlist</p>}
                </div>
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${s.audience === "public" ? "bg-accent/15" : "bg-amber-400/20"}`}>{s.audience === "public" ? "Anyone can see" : "Staff"}</span>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link href={`/app/screens/${s.id}`} className={btn}>Edit</Link>
                <Link href={`/app/screens/${s.id}/play`} className={btn} target="_blank">Open here</Link>
                <Link href={`/app/screens/${s.id}/remote`} className={btn}>Remote</Link>
                {s.link && <button className={btn} onClick={() => copy(s.link!)}>Copy TV link</button>}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold">Add a screen</h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {TEMPLATES.map((t) => (
            <li key={t.key}>
              <button disabled={pending} onClick={() => add(t.key)} className={`${card} h-full w-full text-left hover:border-accent disabled:opacity-50`}>
                <span className="block font-semibold">{t.name}</span>
                <span className="block text-sm text-muted">{t.hint}</span>
                <span className="mt-2 block text-xs text-muted">{t.audience === "public" ? "Public" : "Staff only"}{t.touch ? " · touch" : ""}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className={`${card} space-y-3`}>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="font-semibold">Pictures for screens</h2>
            <p className="text-sm text-muted">Designs from the Graphics studio land here automatically. You can also upload your own pictures, short silent videos (MP4 or WebM, up to 50 MB), or brand material from your suppliers.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/app/marketing/studio" className={btn}>Graphics studio</Link>
            <label className={`${btn} cursor-pointer`}>
              Upload pictures
              <input type="file" aria-describedby={helpId} accept={SCREEN_PHOTO_ACCEPT} multiple className="sr-only" onChange={(event) => {
                enqueuePhotos(Array.from(event.currentTarget.files ?? []), "upload");
                event.currentTarget.value = "";
              }} />
            </label>
            <label className={`${btn} cursor-pointer`}>
              Upload video
              <input type="file" accept="video/mp4,video/webm" className="sr-only" disabled={pending} onChange={(e) => e.target.files?.[0] && uploadVideo(e.target.files[0])} />
            </label>
          </div>
        </div>
        <p id={helpId} className="text-xs text-muted">Select one or more JPG, PNG or WebP photos. Photos are resized before upload, with a 3.5 MB limit per prepared photo.</p>
        {jobs.length > 0 && (
          <div className="rounded-xl border border-line p-3">
            <h3 className="text-sm font-semibold">Photo uploads</h3>
            <ul className="mt-2 space-y-2">
              {jobs.map((job) => (
                <li key={job.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2 text-sm">
                  <div className="min-w-0 break-words" role="status">
                    <p className="font-medium">{job.name}</p>
                    <p className="text-muted">{job.error ? `Failed. ${job.error}` : {
                      queued: "Queued", preparing: "Preparing…", uploading: "Uploading…", uploaded: "Uploaded", failed: "Failed",
                    }[job.status]}</p>
                  </div>
                  {job.status === "failed" && (
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className={btn} onClick={() => retryPhoto(job)}>Retry</button>
                      <label className={`${btn} cursor-pointer focus-within:outline-2`}>
                        Replace file
                        <input type="file" accept={SCREEN_PHOTO_ACCEPT} className="sr-only" onChange={(event) => {
                          const file = event.currentTarget.files?.[0];
                          if (file) retryPhoto(job, file);
                        }} />
                      </label>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        {media.length ? (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {media.map((m) => (
              <li key={m.id} className="overflow-hidden rounded-xl border border-line">
                {m.kind === "video" ? (
                  <video src={m.url} muted playsInline preload="metadata" className="aspect-square w-full bg-background object-contain" aria-label={m.title ?? "Video"} />
                ) : (
                  <img src={m.url} alt={m.title ?? ""} className="aspect-square w-full bg-background object-contain" />
                )}
                <div className="flex items-center justify-between gap-1 p-2 text-xs">
                  <span className="min-w-0 truncate" title={m.title ?? ""}>{m.title ?? SOURCE[m.source]}<span className="block text-muted">{m.kind === "video" ? "Video" : SOURCE[m.source]}</span></span>
                  <button className="text-muted underline" disabled={pending} onClick={() => confirm("Remove this picture? Slides using it will skip it.") && start(async () => void (await deleteScreenImage(m.id)))}>Remove</button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">No pictures yet.</p>
        )}
      </section>

      <section className={`${card} space-y-3`}>
        <h2 className="font-semibold">Brand materials from your suppliers</h2>
        <p className="text-sm text-muted">
          SalonCentric and CosmoProf, and the brands they carry, share ready-made promotions, product photos and posters with licensed pros. Sign in to their pro sites, download the pictures you want, then add them here. They don&rsquo;t offer a way to pull their catalogs in automatically.
        </p>
        <div className="flex flex-wrap gap-2">
          <a className={btn} href="https://www.saloncentric.com" target="_blank" rel="noreferrer">SalonCentric</a>
          <a className={btn} href="https://www.cosmoprofbeauty.com" target="_blank" rel="noreferrer">CosmoProf</a>
          <label className={`${btn} cursor-pointer`}>
            Add brand material
            <input type="file" aria-describedby={helpId} accept={SCREEN_PHOTO_ACCEPT} multiple className="sr-only" onChange={(event) => {
              enqueuePhotos(Array.from(event.currentTarget.files ?? []), "brand");
              event.currentTarget.value = "";
            }} />
          </label>
        </div>
        <p className="text-xs text-muted">Use brand materials only as the brand or supplier allows (usually fine in your own salon to promote products you carry).</p>
      </section>
    </main>
  );
}
