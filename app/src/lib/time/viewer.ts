"use client";

import { useSyncExternalStore } from "react";
import { isTimeZone } from "./zones";

/**
 * Times are shown in the zone of the device looking at them; hours, days and
 * bookings stay anchored to the salon's own zone. The server can't see the
 * device, so a page first renders in the salon's zone and switches to the
 * device's right after it loads (no mismatch while React takes over the page).
 */
export function deviceZone(): string | null {
  try {
    const z = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return z && isTimeZone(z) ? z : null;
  } catch {
    return null;
  }
}

const never = () => () => {};

/** The zone to show times in: this device's, or `fallback` (the salon's) until the page has loaded. */
export function useViewerZone(fallback: string): string {
  return useSyncExternalStore(never, () => deviceZone() ?? fallback, () => fallback);
}
