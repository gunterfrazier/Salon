"use client";

import { useRef, useState } from "react";

/**
 * A box for a physical gift card: swipe it (magnetic stripe reader), scan its
 * barcode, or type the number. Readers and scanners type into the focused box
 * and press Enter, so all three work the same way. Clears after each read.
 */
export function GiftCardReader({ onRead, label = "Gift card", button = "Use card", busy = false, autoFocus = false, keep = false }: { onRead: (raw: string) => void; label?: string; button?: string; busy?: boolean; autoFocus?: boolean; keep?: boolean }) {
  const [value, setValue] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  const go = () => {
    const v = value.trim();
    if (!v || busy) return;
    onRead(v);
    if (!keep) setValue("");
    ref.current?.focus();
  };
  return (
    <div>
      <label className="block text-sm font-semibold" htmlFor="gift-card-reader">{label}</label>
      <div className="mt-1 flex gap-2">
        <input
          id="gift-card-reader"
          ref={ref}
          value={value}
          autoFocus={autoFocus}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              go();
            }
          }}
          placeholder="Swipe, scan or type the card number"
          className="min-w-0 flex-1 rounded-lg border border-line bg-background px-3 py-2 font-mono text-base"
        />
        <button type="button" onClick={go} disabled={busy || !value.trim()} className="rounded-lg border border-line px-3 py-2 text-sm font-semibold disabled:opacity-50">
          {busy ? "Reading…" : button}
        </button>
      </div>
      <p className="mt-1 text-xs text-muted">Card readers and barcode scanners work here: tap the box, then swipe or scan.</p>
    </div>
  );
}
