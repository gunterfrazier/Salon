"use client";

import { useState, useTransition } from "react";
import { shrinkImage } from "@/lib/ui/resize";
import { makePrimary, removeProductPhoto, uploadProductPhoto } from "./actions";

const btn = "rounded-lg border border-line px-3 py-2 text-sm font-semibold hover:bg-background disabled:opacity-60";

export default function PhotosView({ productId, photos }: { productId: string; photos: { id: string; url: string; alt: string }[] }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [alt, setAlt] = useState("");
  return (
    <div className="space-y-4">
      {photos.length > 0 ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {photos.map((p, i) => (
            <li key={p.id} className="space-y-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- the salon's own product photo */}
              <img src={p.url} alt={p.alt || `Product photo ${i + 1}`} className="aspect-square w-full rounded-xl object-cover" />
              <div className="flex flex-wrap gap-2">
                {i === 0 ? <span className="text-xs font-semibold">First photo</span> : <button disabled={pending} onClick={() => start(async () => { const r = await makePrimary(productId, p.id); setMsg(r.ok ? "Moved to first." : r.error); })} className={btn}>Make first</button>}
                <button disabled={pending} onClick={() => start(async () => { const r = await removeProductPhoto(p.id); setMsg(r.ok ? "Removed." : r.error); })} className="text-sm underline">Remove</button>
              </div>
            </li>
          ))}
        </ul>
      ) : <p className="rounded-xl border border-line bg-surface p-4 text-sm text-muted">No photos yet.</p>}
      {photos.length < 5 && (
        <div className="space-y-2 rounded-2xl border border-line bg-surface p-4">
          <label className="block space-y-1 text-sm">
            <span className="font-semibold">Describe the photo (for screen readers)</span>
            <input value={alt} onChange={(e) => setAlt(e.target.value)} maxLength={140} placeholder="e.g. 12 oz bottle, front" className="w-full rounded-lg border border-line bg-background px-3 py-2" />
          </label>
          <label className="block text-sm">
            <span className="font-semibold">Add a photo</span>
            <input type="file" accept="image/jpeg,image/png,image/webp" disabled={pending} className="mt-1 block w-full text-sm"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                start(async () => {
                  const f = new FormData();
                  f.set("productId", productId);
                  f.set("alt", alt);
                  f.set("file", await shrinkImage(file, 1600));
                  const r = await uploadProductPhoto(f);
                  setMsg(r.ok ? "Photo added." : r.error);
                  if (r.ok) setAlt("");
                });
              }} />
          </label>
          <p className="text-xs text-muted">Square photos on a plain background look best. Up to 5.</p>
        </div>
      )}
      {msg && <p role="status" className="text-sm font-semibold">{msg}</p>}
    </div>
  );
}
