"use client";

import { useEffect, useState } from "react";

export type TabIcon = "services" | "team" | "work" | "reviews" | "info";
export type Pill = { label: string; section: string; icon: TabIcon };

/** Simple outline icons for the salon page tabs. */
const ICONS: Record<TabIcon, React.ReactNode> = {
  services: (
    <>
      <circle cx="6" cy="7" r="2.5" />
      <circle cx="6" cy="17" r="2.5" />
      <path d="M8.2 8.3 19 16M8.2 15.7 19 8" />
    </>
  ),
  team: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3.5 19a5.5 5.5 0 0 1 11 0M15.5 5.3a3 3 0 0 1 0 5.4M17.5 13.6a5.5 5.5 0 0 1 3 5.4" />
    </>
  ),
  work: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <circle cx="9" cy="10" r="1.6" />
      <path d="m4 17 4.5-4.5 3.5 3.5 2.5-2.5 5.5 5" />
    </>
  ),
  reviews: <path d="M12 3.8l2.5 5.2 5.7.7-4.2 3.9 1.1 5.6L12 16.4l-5.1 2.8 1.1-5.6-4.2-3.9 5.7-.7z" />,
  info: (
    <>
      <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" />
      <circle cx="12" cy="10" r="2.3" />
    </>
  ),
};

/**
 * The salon page's sticky section tabs: an icon over a short label, every tab
 * in one row so nothing hides off the edge. The tab for the section in view
 * (or the one tapped) is highlighted.
 */
export default function SectionPills({ pills }: { pills: Pill[] }) {
  const [current, setCurrent] = useState(pills[0]?.section ?? null);
  const key = pills.map((p) => p.section).join(",");

  useEffect(() => {
    const els = key.split(",").map((id) => document.getElementById(id)).filter((e): e is HTMLElement => !!e);
    if (!els.length) return;
    // The section whose top has passed just under the sticky bar is "in view".
    const pick = () => {
      let best = els[0].id;
      for (const el of els) if (el.getBoundingClientRect().top <= 120) best = el.id;
      // At the very bottom, the last section counts even if it's short.
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) best = els[els.length - 1].id;
      setCurrent((c) => (c === best ? c : best));
    };
    pick();
    window.addEventListener("scroll", pick, { passive: true });
    window.addEventListener("resize", pick);
    return () => {
      window.removeEventListener("scroll", pick);
      window.removeEventListener("resize", pick);
    };
  }, [key]);

  return (
    <nav aria-label="On this page" className="sticky top-0 z-30 border-b border-line bg-background/95 backdrop-blur">
      <div className="mx-auto grid max-w-2xl px-1 sm:px-4" style={{ gridTemplateColumns: `repeat(${pills.length}, minmax(0, 1fr))` }}>
        {pills.map((p) => {
          const on = p.section === current;
          return (
            <a
              key={p.section}
              href={`#${p.section}`}
              aria-current={on ? "true" : undefined}
              onClick={() => setCurrent(p.section)}
              className="salon-tab relative flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg px-0.5 pt-2 pb-2.5 text-[11px] leading-tight font-medium text-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground sm:text-xs"
            >
              <svg viewBox="0 0 24 24" className="size-6 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {ICONS[p.icon]}
              </svg>
              <span className="max-w-full truncate">{p.label}</span>
              {on && <span className="booking-stroke absolute inset-x-[22%] bottom-0 h-[3px] rounded-full" aria-hidden="true" />}
            </a>
          );
        })}
      </div>
    </nav>
  );
}
