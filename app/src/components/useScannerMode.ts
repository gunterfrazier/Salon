"use client";

import { useSyncExternalStore } from "react";
import { SCANNER_KEY, type ScannerMode } from "@/lib/ui/scanner";

const read = (): ScannerMode => {
  try { return localStorage.getItem(SCANNER_KEY) === "hardware" ? "hardware" : "camera"; } catch { return "camera"; }
};

/** How this device scans barcodes (set on the Printers & scanners page). */
export function useScannerMode(): ScannerMode {
  return useSyncExternalStore((cb) => { window.addEventListener("storage", cb); return () => window.removeEventListener("storage", cb); }, read, () => "camera");
}
