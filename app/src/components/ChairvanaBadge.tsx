/**
 * "Chairvana.app" and the mark, small in the bottom-right corner of every page
 * and screen (salon TV screens with a salon's own design too). A see-through
 * dark pill reads on light and dark pages alike. It never takes taps and moves
 * up above bottom bars (globals.css, .cv-badge).
 */
export function ChairvanaBadge() {
  return (
    <div aria-hidden="true" className="cv-badge pointer-events-none fixed right-2 z-20 flex select-none items-center gap-1 rounded-full bg-black/35 px-2 py-0.5 text-[10px] leading-4 tracking-wide text-white/80 backdrop-blur-sm print:hidden">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/mark-ivory.png" alt="" width={327} height={305} className="h-3 w-auto opacity-90" />
      <span>Chairvana.app</span>
    </div>
  );
}
