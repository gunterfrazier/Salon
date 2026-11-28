/**
 * Booth renters' calendar controls (who sees and books their appointments, and
 * online booking), and which kind of stylist each salon policy applies to.
 */

/** Who at the salon: anyone who sees everyone's calendar, only front desk/managers/owners, or only them. */
export type ShareLevel = "team" | "desk" | "me";
export const SHARE_LEVELS: ShareLevel[] = ["team", "desk", "me"];

export interface Sharing {
  see: ShareLevel;
  book: ShareLevel;
  /** Clients can book them on the salon's booking page. */
  online: boolean;
}

export const DEFAULT_SHARING: Sharing = { see: "team", book: "team", online: true };

const level = (v: unknown, d: ShareLevel): ShareLevel => (SHARE_LEVELS.includes(v as ShareLevel) ? (v as ShareLevel) : d);

/** Stored sharing, cleaned. Booking can't be wider than seeing. */
export function cleanSharing(raw: unknown): Sharing {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const see = level(r.see, DEFAULT_SHARING.see);
  const book = narrower(level(r.book, DEFAULT_SHARING.book), see);
  return { see, book, online: typeof r.online === "boolean" ? r.online : DEFAULT_SHARING.online };
}

const rank: Record<ShareLevel, number> = { team: 2, desk: 1, me: 0 };
const narrower = (a: ShareLevel, b: ShareLevel): ShareLevel => (rank[a] <= rank[b] ? a : b);

/** Booth rent (renter role or booth rent pay) vs. employees on commission/hourly. */
export type StylistKind = "booth" | "commission";

export function kindOf(row: { role?: string | null; pay_type?: string | null }): StylistKind {
  return row.role === "renter" || row.pay_type === "booth_rent" ? "booth" : "commission";
}

/** Only booth renters keep their calendar to themselves; everyone else follows the salon's permissions. */
export const sharingFor = (row: { role?: string | null; pay_type?: string | null; calendar_sharing?: unknown }): Sharing =>
  kindOf(row) === "booth" ? cleanSharing(row.calendar_sharing) : DEFAULT_SHARING;

export interface Viewer {
  staffId: string;
  role: string;
  /** Has "see and manage everyone's appointments". */
  all: boolean;
}

const DESK_ROLES = new Set(["owner", "manager", "front_desk"]);

function reaches(lvl: ShareLevel, v: Viewer): boolean {
  if (!v.all) return false;
  return lvl === "team" || (lvl === "desk" && DESK_ROLES.has(v.role));
}

/** May this person see the stylist's appointments? */
export const canSee = (v: Viewer, target: { id: string; sharing: Sharing }) => target.id === v.staffId || reaches(target.sharing.see, v);

/** May this person book, move, or check out the stylist's appointments? */
export const canBookFor = (v: Viewer, target: { id: string; sharing: Sharing }) => target.id === v.staffId || reaches(target.sharing.book, v);

/** Which stylists a salon policy covers. */
export type Scope = "both" | "commission" | "booth";
export const SCOPES: { key: Scope; label: string }[] = [
  { key: "both", label: "Everyone" },
  { key: "commission", label: "Commission and hourly only" },
  { key: "booth", label: "Booth renters only" },
];

export interface PolicyScope {
  /** Sick-day substitutes and discounts. */
  sick: Scope;
  /** Stylists' own prices and times. */
  ownPrices: Scope;
}

export const DEFAULT_SCOPE: PolicyScope = { sick: "both", ownPrices: "both" };

const scope = (v: unknown, d: Scope): Scope => (v === "both" || v === "commission" || v === "booth" ? v : d);

export function cleanPolicyScope(raw: unknown): PolicyScope {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return { sick: scope(r.sick, DEFAULT_SCOPE.sick), ownPrices: scope(r.ownPrices, DEFAULT_SCOPE.ownPrices) };
}

export const applies = (s: Scope, kind: StylistKind) => s === "both" || s === kind;
