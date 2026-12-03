"use client";

import { formatClock, formatDateTime, formatDay, formatTime, formatTimeRange, wallParts } from "@/lib/time/zone";
import { useViewerZone } from "@/lib/time/viewer";

type Props = {
  /** The moment (ISO string or Date). */
  at: string | Date;
  /** The salon's zone: used until the page loads, then the device's zone takes over. */
  tz: string;
  /**
   * time: "3:30 PM CST" · clock: "3:30 PM" (only next to a zone shown nearby) ·
   * range: "3:30 – 5 PM CST" (needs `end`) · datetime: "Dec 1, 2026, 3:30 PM CST" ·
   * day: "Tue, Dec 1 · 3:30 PM CST" · long: "Tuesday, December 1 at 3:30 PM CST"
   */
  as?: "time" | "clock" | "range" | "datetime" | "day" | "long";
  end?: string | Date;
  weekday?: boolean;
  year?: boolean;
  className?: string;
};

/** A time shown in the viewer's own time zone, with the zone's abbreviation. */
export default function When({ at, tz, as = "time", end, weekday, year, className }: Props) {
  const zone = useViewerZone(tz);
  const d = typeof at === "string" ? new Date(at) : at;
  const text =
    as === "clock" ? formatClock(d, zone)
    : as === "range" && end ? formatTimeRange(d, typeof end === "string" ? new Date(end) : end, zone)
    : as === "datetime" ? formatDateTime(d, zone, { weekday, year })
    : as === "day" ? `${formatDay(wallParts(d, zone).date)} · ${formatTime(d, zone)}`
    : as === "long" ? `${formatDay(wallParts(d, zone).date, { weekday: "long", month: "long", day: "numeric" })} at ${formatTime(d, zone)}`
    : formatTime(d, zone);
  return (
    <time dateTime={d.toISOString()} className={className} suppressHydrationWarning>
      {text}
    </time>
  );
}
