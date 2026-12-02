/** Unpaid breaks inside a shift: [{start, end}] in ISO time, end null while on break. */
export interface Break {
  start: string;
  end: string | null;
}

export function cleanBreaks(raw: unknown): Break[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((b): b is { start: string; end?: string | null } => !!b && typeof b === "object" && typeof (b as Break).start === "string" && !Number.isNaN(Date.parse((b as Break).start)))
    .map((b) => ({ start: b.start, end: typeof b.end === "string" && !Number.isNaN(Date.parse(b.end)) ? b.end : null }));
}

export const onBreak = (breaks: Break[]) => breaks.some((b) => b.end === null);

export function startBreak(breaks: Break[], now: Date): { ok: true; breaks: Break[] } | { ok: false; error: string } {
  if (onBreak(breaks)) return { ok: false, error: "You're already on a break." };
  return { ok: true, breaks: [...breaks, { start: now.toISOString(), end: null }] };
}

export function endBreak(breaks: Break[], now: Date): { ok: true; breaks: Break[] } | { ok: false; error: string } {
  if (!onBreak(breaks)) return { ok: false, error: "You're not on a break." };
  return { ok: true, breaks: breaks.map((b) => (b.end === null ? { ...b, end: now.toISOString() } : b)) };
}

/** Minutes on break, counting an open break up to `until` (clock-out, or now). */
export function breakMinutes(breaks: Break[], until: string | null): number {
  let ms = 0;
  for (const b of breaks) {
    const end = b.end ?? until;
    if (!end) continue;
    ms += Math.max(0, Date.parse(end) - Date.parse(b.start));
  }
  return Math.round(ms / 60000);
}
