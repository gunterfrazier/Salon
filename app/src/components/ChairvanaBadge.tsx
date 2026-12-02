import { BrandMark } from "./Brand";

/**
 * "Chairvana.app" and the mark as a thin, quiet strip across the bottom.
 * - Phones and small tablets: it sits inside the bottom tab bar, under the
 *   buttons and above the phone's gesture bar (TabBar passes `inBar`).
 * - Everywhere else: it's the last line of the page (root layout). That copy
 *   hides itself whenever a tab bar is showing (globals.css, .cv-badge).
 * TV screens use ChairvanaCornerMark instead, so a strip never cuts into slides.
 */
export function ChairvanaBadge({ inBar = false }: { inBar?: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={`${inBar ? "cv-badge-bar border-t border-line/60" : "cv-badge border-t border-line bg-surface"} pointer-events-none flex select-none items-center justify-center gap-1 py-0.5 text-[10px] leading-4 tracking-wide text-foreground/80 print:hidden`}
    >
      <BrandMark className="h-3 w-auto dark:text-water" />
      <span>Chairvana.app</span>
    </div>
  );
}

/** The small corner pill, kept for TV screens only. */
export function ChairvanaCornerMark() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed bottom-2 right-12 z-20 flex select-none items-center gap-1 rounded-full bg-black/35 px-2 py-0.5 text-[10px] leading-4 tracking-wide text-white/80 backdrop-blur-sm print:hidden">
      <BrandMark className="h-3 w-auto text-water" />
      <span>Chairvana.app</span>
    </div>
  );
}
