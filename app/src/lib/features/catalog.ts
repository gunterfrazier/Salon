import type { Permission } from "@/lib/auth/permissions";

/**
 * Which parts of Chairvana a salon uses. One policy, used by every entry point:
 * staff menus, Today cards, direct page URLs, server actions and the public
 * booking and shop pages.
 *
 * Resolution, in order:
 *  1. Everything on: a salon that never chose (businesses.features and the
 *     group's defaults both empty) works exactly as it did before.
 *  2. The organization's defaults (salon_groups.feature_defaults) for every location.
 *  3. This salon's or location's own choices (businesses.features).
 *  4. Dependencies: a feature whose required feature is off is off too.
 * Then each person's role and permissions still apply on top.
 */

export const FEATURES = [
  { key: "online_booking", group: "Clients", label: "Online booking", hint: "Clients book themselves from your salon page.", paths: [], perms: [] },
  { key: "deposits", group: "Clients", label: "Deposits", hint: "Take deposits when booking, by your policies.", paths: [], perms: [], requires: [] },
  { key: "reminders", group: "Clients", label: "Appointment reminders", hint: "Automatic reminder texts and emails before visits.", paths: [], perms: [] },
  { key: "waitlist", group: "Clients", label: "Waitlist", hint: "Clients wait for an opening; you get a match when one frees up.", paths: ["/app/waitlist"], perms: [] },
  { key: "walkins", group: "Clients", label: "Walk-ins and online line", hint: "A walk-in line, with an option to join online.", paths: ["/app/walkins"], perms: [] },
  { key: "inbox", group: "Clients", label: "Client messages", hint: "Read and answer client texts in the Inbox.", paths: ["/app/inbox"], perms: ["inbox.use"] },
  { key: "forms", group: "Clients", label: "Intake forms", hint: "Consultation and consent forms for clients to fill in.", paths: ["/app/settings/forms"], perms: [] },
  { key: "formulas", group: "Clients", label: "Color formulas", hint: "Keep each client's color formulas.", paths: [], perms: ["formulas"] },
  { key: "marketing", group: "Clients", label: "Marketing and reviews", hint: "Promotions, specials, stories and review requests.", paths: ["/app/marketing", "/app/reviews"], perms: [] },
  { key: "checkout", group: "Money", label: "Checkout", hint: "Take payment for appointments and print receipts.", paths: ["/app/receipt"], perms: ["checkout"] },
  { key: "retail", group: "Money", label: "Retail and gift cards", hint: "Sell products and gift cards, to clients or anyone.", paths: ["/app/sell"], perms: ["sell"] },
  { key: "storefront", group: "Money", label: "Online store", hint: "Clients order products online for pickup.", paths: ["/app/sell/orders", "/app/settings/store"], perms: [], requires: ["retail"] },
  { key: "inventory", group: "Money", label: "Inventory", hint: "Track stock, counts, labels and supplier orders.", paths: ["/app/inventory"], perms: ["inventory.view", "inventory.manage", "inventory.count", "inventory.order"] },
  { key: "reports", group: "Money", label: "Reports", hint: "Sales, scorecards, daily close and custom reports.", paths: ["/app/reports"], perms: ["reports.view"] },
  { key: "team", group: "Team", label: "Team", hint: "Invite staff, set roles and approvals.", paths: ["/app/team", "/app/approvals"], perms: [] },
  { key: "time_clock", group: "Team", label: "Time clock and staff schedule", hint: "Clock in and out, shifts and timesheets.", paths: ["/app/clock", "/app/shifts"], perms: ["time.manage"] },
  { key: "front_desk", group: "Front desk", label: "Front desk", hint: "A desk screen for check-in, checkout and the day's book.", paths: ["/app/front-desk"], perms: [] },
  { key: "kiosk", group: "Front desk", label: "Kiosk tablets", hint: "Self check-in and clock-in tablets.", paths: ["/app/devices", "/app/kiosk"], perms: [] },
  { key: "printing", group: "Front desk", label: "Printers and labels", hint: "Receipt printers, cards and shelf labels.", paths: ["/app/print-station", "/app/print"], perms: [] },
  { key: "screens", group: "Front desk", label: "TV screens", hint: "Menus, specials and the line on salon TVs.", paths: ["/app/screens", "/app/display"], perms: [] },
  { key: "locations", group: "Team", label: "Locations", hint: "Several locations under one organization.", paths: ["/app/locations"], perms: [] },
] as const satisfies readonly { key: string; group: string; label: string; hint: string; paths: readonly string[]; perms: readonly Permission[]; requires?: readonly string[] }[];

export type Feature = (typeof FEATURES)[number]["key"];
export type FeatureMap = Partial<Record<Feature, boolean>>;
export type SetupProfile = "solo" | "team" | "multi";

export const ALL_FEATURES = FEATURES.map((f) => f.key) as Feature[];
const byKey = new Map<string, (typeof FEATURES)[number]>(FEATURES.map((f) => [f.key, f]));
export const featureInfo = (key: Feature) => byKey.get(key)!;
export const isFeature = (key: string): key is Feature => byKey.has(key);

/** Required features: a feature only works when these are on. */
export function requiresOf(key: Feature): Feature[] {
  const f = byKey.get(key) as { requires?: readonly string[] } | undefined;
  return ((f?.requires ?? []) as string[]).filter(isFeature);
}

/** Only known features with true/false values. */
export function cleanFeatures(raw: unknown): FeatureMap | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: FeatureMap = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (isFeature(k) && typeof v === "boolean") out[k] = v;
  return out;
}

/** The features a salon has on, from its organization's defaults and its own choices. */
export function resolveFeatures(groupDefaults: unknown, own: unknown): Set<Feature> {
  const on = new Set<Feature>(ALL_FEATURES);
  for (const layer of [cleanFeatures(groupDefaults), cleanFeatures(own)]) {
    if (!layer) continue;
    for (const [k, v] of Object.entries(layer) as [Feature, boolean][]) {
      if (v) on.add(k);
      else on.delete(k);
    }
  }
  // A feature without what it needs is off. Repeat until nothing changes (chains).
  let changed = true;
  while (changed) {
    changed = false;
    for (const k of [...on]) {
      if (requiresOf(k).some((r) => !on.has(r))) {
        on.delete(k);
        changed = true;
      }
    }
  }
  return on;
}

/** True when the salon never chose features: everything behaves as before. */
export const isLegacy = (groupDefaults: unknown, own: unknown) => !cleanFeatures(groupDefaults) && !cleanFeatures(own);

/** The feature a staff page belongs to (the longest matching path), or null for core pages. */
export function featureForPath(path: string): Feature | null {
  let best: { key: Feature; len: number } | null = null;
  for (const f of FEATURES) {
    for (const p of f.paths as readonly string[]) {
      if ((path === p || path.startsWith(`${p}/`)) && (!best || p.length > best.len)) best = { key: f.key, len: p.length };
    }
  }
  return best?.key ?? null;
}

/**
 * Permissions with a feature turned off. The owner keeps them, so they can
 * finish refunds, orders and appointments already under way; menus and cards
 * still hide the feature for them too.
 */
export function trimPermissions(perms: Set<Permission>, features: Set<Feature>, role: string): Set<Permission> {
  if (role === "owner") return perms;
  const out = new Set(perms);
  for (const f of FEATURES) if (!features.has(f.key)) for (const p of f.perms as readonly Permission[]) out.delete(p);
  return out;
}

/** The workspace each kind of salon starts with, and what to suggest turning on when needed. */
export const PROFILES: Record<SetupProfile, { label: string; description: string; on: Feature[]; suggested: Feature[] }> = {
  solo: {
    label: "Solo stylist",
    description: "Just you: your book, your clients, your money.",
    on: ["online_booking"],
    suggested: ["checkout", "inventory", "formulas", "waitlist", "reminders"],
  },
  team: {
    label: "Salon with a team",
    description: "One location with stylists, maybe a front desk.",
    on: ["online_booking", "team", "front_desk"],
    suggested: ["checkout", "retail", "inventory", "forms", "reminders", "kiosk", "storefront", "reports"],
  },
  multi: {
    label: "Several locations",
    description: "An organization with more than one salon.",
    on: ["online_booking", "team", "locations"],
    suggested: ["front_desk", "kiosk", "printing", "checkout", "retail", "inventory", "storefront", "reminders", "inbox", "marketing", "reports"],
  },
};

/** A full on/off map for a new salon from the profile and the owner's changes. */
export function featuresForProfile(profile: SetupProfile, chosen?: Iterable<Feature>): Record<Feature, boolean> {
  const on = new Set<Feature>(chosen ?? PROFILES[profile].on);
  return Object.fromEntries(ALL_FEATURES.map((k) => [k, on.has(k)])) as Record<Feature, boolean>;
}

/** Features to switch on with this one so it works (its requirements, recursively). */
export function withRequirements(keys: Iterable<Feature>): Set<Feature> {
  const out = new Set<Feature>();
  const add = (k: Feature) => {
    if (out.has(k)) return;
    out.add(k);
    requiresOf(k).forEach(add);
  };
  for (const k of keys) add(k);
  return out;
}

/** Features that stop working when this one is turned off. */
export function dependentsOf(key: Feature): Feature[] {
  return ALL_FEATURES.filter((k) => requiresOf(k).includes(key));
}
