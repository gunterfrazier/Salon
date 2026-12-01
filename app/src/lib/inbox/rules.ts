/**
 * The shared inbox: pure rules for routing an incoming text to a salon,
 * keying threads, unread state and cleaning message text.
 */
import { phoneKey } from "../clients/import";

export type InboxChannel = "sms" | "email";

/** A thread's contact: 10-digit phone or lowercased email. Null when it can't be one. */
export function contactKey(channel: InboxChannel, raw: string): string | null {
  if (channel === "sms") {
    const k = phoneKey(raw);
    return k.length === 10 ? k : null;
  }
  const e = raw.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 254 ? e : null;
}

/** "(256) 555-0100" for a 10-digit key; emails as they are. */
export function showContact(channel: InboxChannel, key: string): string {
  return channel === "sms" && /^\d{10}$/.test(key) ? `(${key.slice(0, 3)}) ${key.slice(3, 6)}-${key.slice(6)}` : key;
}

export interface Candidate {
  businessId: string;
  clientId: string;
  /** Last message the salon sent this client. */
  lastOutboundAt: string | null;
  /** Last appointment start (past or upcoming). */
  lastVisitAt: string | null;
  clientCreatedAt: string;
}

/**
 * One salon number serves every salon, so a reply goes to the salon that
 * last texted this person; failing that, the one they last visited; failing
 * that, the one that added them most recently.
 */
export function pickCandidate(list: Candidate[]): Candidate | null {
  if (!list.length) return null;
  const t = (s: string | null) => (s ? Date.parse(s) : -Infinity);
  return [...list].sort((a, b) =>
    t(b.lastOutboundAt) - t(a.lastOutboundAt) ||
    t(b.lastVisitAt) - t(a.lastVisitAt) ||
    t(b.clientCreatedAt) - t(a.clientCreatedAt) ||
    a.businessId.localeCompare(b.businessId))[0];
}

/** Unread for this person: a client message after they last opened the thread. */
export function isUnread(lastInboundAt: string | null, readAt: string | null): boolean {
  if (!lastInboundAt) return false;
  return !readAt || Date.parse(lastInboundAt) > Date.parse(readAt);
}

/** Trim, collapse runs of blank lines, cap the length. */
export function cleanBody(raw: unknown, max = 1600): string | null {
  const s = String(raw ?? "").replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return s ? s.slice(0, max) : null;
}

export type ThreadFilter = "open" | "mine" | "unassigned" | "closed";
export const isThreadFilter = (v: string): v is ThreadFilter => ["open", "mine", "unassigned", "closed"].includes(v);
