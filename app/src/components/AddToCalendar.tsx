"use client";

import { useMemo } from "react";
import { googleCalendarUrl, icsFile } from "@/lib/calendar/event";

export type CalendarLink = { start: string; end: string; title: string; location: string | null; details: string; file: string | null; uid?: string };

/**
 * "Add to calendar": the appointment's calendar file (opens in Apple Calendar,
 * Outlook and most Android calendars) and a Google Calendar link. Calendars
 * keep the time in UTC and show it in the device's own zone.
 */
export default function AddToCalendar({ event, className = "" }: { event: CalendarLink; className?: string }) {
  const e = useMemo(() => ({ uid: event.uid ?? `${event.start}-${event.title}@chairvana.app`, start: new Date(event.start), end: new Date(event.end), title: event.title, location: event.location, details: event.details }), [event]);
  // Without a saved link (e.g. the demo), the file is made right here.
  const fileHref = event.file ?? `data:text/calendar;charset=utf-8,${encodeURIComponent(icsFile(e))}`;
  const btn = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-semibold hover:border-foreground";
  return (
    <div className={`flex flex-wrap gap-2 ${className}`}>
      <a href={fileHref} download={event.file ? undefined : "appointment.ics"} className={btn}>
        <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18M12 14v4M10 16h4" /></svg>
        Add to calendar
      </a>
      <a href={googleCalendarUrl(e)} target="_blank" rel="noreferrer" className={btn}>Google Calendar</a>
    </div>
  );
}
