"use client";

import { useEffect, useRef, useState } from "react";

export type Pill = { label: string; href: string; section?: string; external?: boolean };

/**
 * The salon page's sticky section links: one row of pills that scrolls sideways
 * on phones. The pill for the section in view (or the one tapped) is filled.
 */
export default function SectionPills({ pills }: { pills: Pill[] }) {
  const sections = pills.filter((p) => p.section).map((p) => p.section!);
  const [current, setCurrent] = useState(sections[0] ?? null);
  const row = useRef<HTMLDivElement>(null);
  const key = sections.join(",");

  useEffect(() => {
    const els = key.split(",").map((id) => document.getElementById(id)).filter((e): e is HTMLElement => !!e);
    if (!els.length) return;
    // The section whose top has passed just under the sticky bar is "in view".
    const pick = () => {
      const line = 120;
      let best = els[0].id;
      for (const el of els) if (el.getBoundingClientRect().top <= line) best = el.id;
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

  // Keep the filled pill in view in the sideways row.
  useEffect(() => {
    const el = row.current?.querySelector<HTMLElement>('[aria-current="true"]');
    el?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [current]);

  return (
    <nav aria-label="On this page" className="sticky top-0 z-30 border-b border-line bg-background/95 backdrop-blur">
      <div ref={row} className="mx-auto flex max-w-2xl gap-2 overflow-x-auto px-4 py-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {pills.map((p) => {
          const on = !!p.section && p.section === current;
          return (
            <a
              key={p.href}
              href={p.href}
              rel={p.external ? "noopener" : undefined}
              aria-current={on ? "true" : undefined}
              onClick={() => p.section && setCurrent(p.section)}
              className={`inline-flex min-h-10 shrink-0 items-center rounded-full border px-4 text-sm font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground ${
                on ? "border-foreground bg-foreground text-background" : "border-line bg-surface text-foreground hover:border-foreground/50"
              }`}
            >
              {p.label}
              {p.external && <span aria-hidden="true">&nbsp;↗</span>}
            </a>
          );
        })}
      </div>
    </nav>
  );
}
