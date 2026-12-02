"use client";

import { useDeferredValue } from "react";

/**
 * The client's phone booking screen, as it looks (390 × 844, shown at half
 * size). Unsaved accent and photo crop come in the address, so changes show
 * before they're saved. Sample openings only: nothing is booked.
 */
export function PhonePreview({ accent, focus, title = "Phone preview" }: { accent?: string | null; focus?: { x: number; y: number }; title?: string }) {
  const q = new URLSearchParams();
  if (accent) q.set("accent", accent);
  if (focus) {
    q.set("fx", String(Math.round(focus.x)));
    q.set("fy", String(Math.round(focus.y)));
  }
  const src = useDeferredValue(`/app/setup/preview?${q.toString()}`);
  return (
    <figure className="space-y-2">
      <div className="relative h-[422px] w-[195px] overflow-hidden rounded-[2rem] border-[6px] border-[#0f0f11] bg-[#0f0f11]">
        <iframe src={src} title={title} loading="lazy" className="absolute left-0 top-0 h-[844px] w-[390px] origin-top-left scale-50 border-0" />
      </div>
      <figcaption className="text-xs text-muted">Sample times. Nothing is booked.</figcaption>
    </figure>
  );
}
