"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { savePreferences } from "@/app/app/me/actions";

const Bookmark = ({ on }: { on: boolean }) => (
  <svg viewBox="0 0 24 24" className="size-[1.1em] shrink-0" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
    <path d="M6.5 3.5h11v17L12 16.5l-5.5 4z" />
  </svg>
);

/**
 * "Save salon" over the cover. Signed-in clients save it as their salon or take
 * it off; everyone else is sent to make an account first.
 */
export default function SaveSalonButton({ businessId, signedIn, saved, short = false }: { businessId: string; signedIn: boolean; saved: boolean; short?: boolean }) {
  const [on, setOn] = useState(saved);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const cls = "inline-flex min-h-11 items-center gap-1 rounded-lg underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2";
  if (!signedIn) {
    return (
      <Link href="/signup" className={`${cls} underline`}>
        <Bookmark on={false} />
        {short ? <span aria-label="Save salon">Save</span> : "Save salon"}
      </Link>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        aria-pressed={on}
        disabled={pending}
        className={`${cls} ${on ? "font-semibold" : "underline"} disabled:opacity-60`}
        onClick={() =>
          start(async () => {
            setErr(null);
            const r = await savePreferences({ businessId: on ? null : businessId, staffId: null });
            if (r.ok) setOn(!on);
            else setErr(r.error);
          })
        }
      >
        <Bookmark on={on} />
        {on ? "Saved" : short ? <span aria-label="Save salon">Save</span> : "Save salon"}
      </button>
      {err && <span role="alert" className="text-sm text-red-200">{err}</span>}
    </span>
  );
}
