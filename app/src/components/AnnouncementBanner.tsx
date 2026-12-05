"use client";

import { useState, useTransition } from "react";
import { dismissAnnouncement } from "@/app/app/help/announce-actions";

/** A notice from Chairvana (new features, holiday cut-offs, outages). Each person can dismiss it. */
export default function AnnouncementBanner({ id, title, body, level }: { id: string; title: string; body: string; level: string }) {
  const [gone, setGone] = useState(false);
  const [, start] = useTransition();
  if (gone) return null;
  return (
    <div role="status" className={`mx-auto mt-3 flex max-w-5xl items-start gap-3 rounded-xl border px-4 py-3 text-sm ${level === "warning" ? "border-amber-500/60 bg-amber-500/10" : "border-line bg-surface"}`}>
      <span className="flex-1"><strong>{title}</strong>{body && <span className="block whitespace-pre-line text-muted">{body}</span>}</span>
      <button aria-label="Dismiss" onClick={() => { setGone(true); start(() => dismissAnnouncement(id)); }} className="rounded-full px-2 text-lg leading-none text-muted hover:text-foreground">×</button>
    </div>
  );
}
