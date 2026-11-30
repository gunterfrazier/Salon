/* eslint-disable @next/next/no-img-element -- salon media thumbnails */
import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { SCREEN_PHOTO_ACCEPT } from "@/lib/screens/photo-upload";
import { prepareScreenPhoto } from "@/lib/screens/prepare-photo";
import { uploadScreenImage } from "../actions";

export type EditorMedia = { id: string; url: string; title: string | null; kind?: "image" | "video" };

export default function SlidePhotoPicker({ media, selected, onSelect, uploadPhotoAction = uploadScreenImage }: {
  media: EditorMedia[];
  selected?: string;
  onSelect: (id: string | undefined) => void;
  uploadPhotoAction?: typeof uploadScreenImage;
}) {
  const router = useRouter();
  const id = useId();
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ file: File; uploadId: string; message: string } | null>(null);
  const results = media.filter((picture) => picture.kind !== "video" && (picture.title ?? "Untitled photo").toLowerCase().includes(query.trim().toLowerCase()));

  async function upload(file: File, uploadId = crypto.randomUUID()) {
    const title = file.name.replace(/\.[^.]+$/, "").slice(0, 80);
    setBusy(true);
    setFailure(null);
    try {
      const form = new FormData();
      form.set("file", await prepareScreenPhoto(file));
      form.set("source", "upload");
      form.set("title", title);
      form.set("uploadId", uploadId);
      const result = await uploadPhotoAction(form);
      if (!result.ok) throw new Error(result.error);
      setQuery("");
      onSelect(result.id);
      router.refresh();
    } catch (error) {
      setFailure({ file, uploadId, message: error instanceof Error ? error.message : "Couldn't upload the photo. Try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold">Slide photo</legend>
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={id} className="sr-only">Search photos</label>
        <input id={id} type="search" className="min-h-11 min-w-0 flex-1 rounded-lg border border-line bg-background px-3" placeholder="Search photos" value={query} onChange={(event) => setQuery(event.target.value)} />
        <label className="cursor-pointer rounded-lg border border-line px-3 py-2 text-sm focus-within:outline-2">
          Upload photo
          <input type="file" accept={SCREEN_PHOTO_ACCEPT} disabled={busy} className="sr-only" onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            if (file) void upload(file);
            event.currentTarget.value = "";
          }} />
        </label>
        {selected && <button type="button" className="min-h-11 px-2 text-sm underline" onClick={() => onSelect(undefined)}>Clear photo</button>}
      </div>
      {busy && <p role="status" className="text-sm">Uploading photo…</p>}
      {failure && <div role="alert" className="text-sm">{failure.message} <button type="button" className="min-h-11 px-2 underline" onClick={() => void upload(failure.file, failure.uploadId)}>Retry upload</button></div>}
      <ul className="grid max-h-64 grid-cols-2 gap-2 overflow-y-auto p-1 sm:grid-cols-4">
        {results.map((picture) => (
          <li key={picture.id} className="min-w-0">
            <button type="button" aria-pressed={selected === picture.id} className="w-full overflow-hidden rounded-lg border border-line aria-pressed:ring-2 aria-pressed:ring-accent" onClick={() => onSelect(picture.id)}>
              <img src={picture.url} alt="" loading="lazy" className="aspect-video w-full bg-background object-contain" />
              <span className="block truncate px-2 py-1 text-xs">{picture.title || "Untitled photo"}</span>
            </button>
          </li>
        ))}
      </ul>
      {results.length === 0 && <p className="text-sm text-muted">{query ? "No photos match this search." : "Upload a photo to build your gallery."}</p>}
    </fieldset>
  );
}
