/** The name a person shows as on calendars, booking pages and messages. */

export const NAME_MAX = 60;

/** Trimmed, single-spaced and capped; "" when there's nothing usable (or it's an email address). */
export function cleanDisplayName(raw: unknown): string {
  const s = String(raw ?? "").replace(/\s+/g, " ").trim().slice(0, NAME_MAX);
  return s.includes("@") ? "" : s;
}

/** True when the name was never really chosen: empty, an email address, or the part of the email before the @. */
export function needsDisplayName(name: string | null | undefined, email: string | null | undefined): boolean {
  const n = (name ?? "").trim().toLowerCase();
  if (!n || n.includes("@")) return true;
  const local = (email ?? "").split("@")[0]?.trim().toLowerCase();
  return !!local && n === local;
}

/** A starting name for a new team record: the name they gave at sign-up, else the email's first part (they're asked to change it). */
export function startingName(user: { email?: string | null; user_metadata?: Record<string, unknown> | null }): string {
  const meta = user.user_metadata ?? {};
  for (const k of ["display_name", "full_name", "name"]) {
    const v = cleanDisplayName(meta[k]);
    if (v) return v;
  }
  return (user.email ?? "").split("@")[0] || "New team member";
}
