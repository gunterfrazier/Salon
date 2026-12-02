"use client";

import { useEffect, useRef, useState } from "react";

type HoursRow = { key: string; day: string; text: string; closed: boolean };

const Icon = ({ d }: { d: React.ReactNode }) => (
  <svg viewBox="0 0 24 24" className="size-[1.15rem] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d}
  </svg>
);
const CLOCK = (
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </>
);
const PIN = (
  <>
    <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" />
    <circle cx="12" cy="10" r="2.3" />
  </>
);

/** A pop-up card over the page (closes with ✕, Escape or a tap outside). */
function Popup({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-3xl [text-shadow:none] border border-line bg-surface p-0 text-foreground shadow-2xl backdrop:bg-black/60 max-sm:mb-[max(1rem,env(safe-area-inset-bottom))]"
    >
      <div className="p-5">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-xl font-extrabold tracking-tight">
            {title}
            <span className="booking-stroke mt-1.5 block h-1 w-10 rounded-full" aria-hidden="true" />
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="-m-2 flex size-11 items-center justify-center rounded-full text-xl focus-visible:outline-2 focus-visible:outline-foreground">
            ✕
          </button>
        </div>
        <div className="mt-4">{children}</div>
      </div>
    </dialog>
  );
}

/**
 * "Hours" or "Directions" on the salon's name panel. Hours opens the week;
 * Directions opens the address with a button for the phone's maps app.
 */
export default function VisitLinks({ show, name, hours = [], today = "", tz = "", address = null }: { show: "hours" | "directions"; name: string; hours?: HoursRow[]; today?: string; tz?: string; address?: string | null }) {
  const [open, setOpen] = useState<"hours" | "directions" | null>(null);
  // Phones open their own maps app: Apple Maps on iPhone and iPad, Google Maps elsewhere.
  const [apple, setApple] = useState(false);
  useEffect(() => {
    const ua = navigator.userAgent;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reading the device once after it loads
    setApple(/iPhone|iPad|iPod|Macintosh/.test(ua) && (/Mobile|iPad/.test(ua) || navigator.maxTouchPoints > 1));
  }, []);
  const q = address ? encodeURIComponent(address) : "";
  const appleUrl = `https://maps.apple.com/?daddr=${q}&q=${encodeURIComponent(name)}`;
  const googleUrl = `https://www.google.com/maps/dir/?api=1&destination=${q}`;
  const btn = "inline-flex min-h-11 items-center gap-1.5 rounded-lg text-base underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2";

  return (
    <>
      {show === "hours" && (
        <button type="button" className={btn} onClick={() => setOpen("hours")} aria-haspopup="dialog">
          <Icon d={CLOCK} />
          Hours
        </button>
      )}
      {show === "directions" && address && (
        <button type="button" className={btn} onClick={() => setOpen("directions")} aria-haspopup="dialog">
          <Icon d={PIN} />
          Directions
        </button>
      )}

      {show === "hours" && (
      <Popup open={open === "hours"} onClose={() => setOpen(null)} title="Hours">
        <ul className="text-base">
          {hours.map((h) => (
            <li key={h.key} className={`flex justify-between gap-4 border-b border-line py-2 last:border-0 ${h.key === today ? "font-bold" : ""} ${h.closed ? "text-muted" : ""}`}>
              <span>
                {h.day}
                {h.key === today && <span className="ml-2 rounded-full bg-foreground px-2 py-0.5 text-[11px] text-background">Today</span>}
              </span>
              <span className="text-right tabular-nums">{h.text}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-muted">Times are {tz}.</p>
      </Popup>
      )}

      {show === "directions" && address && (
        <Popup open={open === "directions"} onClose={() => setOpen(null)} title="Directions">
          <p className="text-base font-semibold">{name}</p>
          <p className="mt-1 text-base">{address}</p>
          <a href={apple ? appleUrl : googleUrl} target="_blank" rel="noreferrer" className="booking-continue mt-5 flex min-h-12 items-center justify-center gap-2 rounded-2xl text-base font-bold focus-visible:outline-2 focus-visible:outline-offset-2">
            <Icon d={PIN} />
            Open in {apple ? "Apple Maps" : "Maps"}
          </a>
          <a href={apple ? googleUrl : appleUrl} target="_blank" rel="noreferrer" className="mt-3 block text-center text-sm underline underline-offset-4">
            Use {apple ? "Google Maps" : "Apple Maps"} instead
          </a>
        </Popup>
      )}
    </>
  );
}
