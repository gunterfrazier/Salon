"use client";

import { useEffect, useRef } from "react";
import { ScanDetector } from "@/lib/ui/scanner";

const editable = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)) && !el.hasAttribute("data-scan-ok");

/**
 * Listen for a wired or Bluetooth barcode scanner anywhere on the page. Scans
 * while someone is typing in a form field are left to that field (mark a field
 * data-scan-ok to have scans in it caught here instead).
 */
export function useHardwareScanner(onScan: (code: string) => void, enabled = true) {
  const cb = useRef(onScan);
  useEffect(() => { cb.current = onScan; }, [onScan]);
  useEffect(() => {
    if (!enabled) return;
    const d = new ScanDetector();
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || editable(e.target)) return;
      const now = performance.now();
      const code = d.key(e.key, now);
      if (code) {
        e.preventDefault();
        cb.current(code);
      } else if (e.key === "Enter" && d.busy(now)) e.preventDefault();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [enabled]);
}
