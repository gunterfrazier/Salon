import type { Feature } from "./catalog";

/** What a salon has set up, as far as features care. */
export interface SetupFacts {
  /** Services clients can book online (not archived, bookable online, not add-ons). */
  bookableServices: number;
  /** Team members clients can book online. */
  providers: number;
  /** Weekly hours with at least one open day. */
  hasHours: boolean;
  /** Payment options enabled for deposits. */
  depositMethods: number;
  /** Walk-ins: the salon takes walk-ins only (no appointments). */
  walkinsOnly?: boolean;
}

export interface Requirement {
  key: string;
  label: string;
  done: boolean;
  /** Where to fix it. */
  href: string;
}

/**
 * What each feature still needs before it really works. Shown to the owner in
 * setup and in Settings → Features; online booking only opens when it's all done.
 */
export function requirementsFor(feature: Feature, f: SetupFacts): Requirement[] {
  switch (feature) {
    case "online_booking":
      if (f.walkinsOnly) return [];
      return [
        { key: "service", label: "At least one service clients can book online", done: f.bookableServices > 0, href: "/app/settings/services" },
        { key: "provider", label: "Someone who takes appointments", done: f.providers > 0, href: "/app/team" },
        { key: "hours", label: "Weekly hours with at least one open day", done: f.hasHours, href: "/app/settings/schedule" },
      ];
    case "deposits":
      return [{ key: "payment", label: "A payment option for deposits", done: f.depositMethods > 0, href: "/app/settings/payments" }];
    default:
      return [];
  }
}

/** Requirements still open for the features that are on. */
export function outstanding(features: Iterable<Feature>, f: SetupFacts): (Requirement & { feature: Feature })[] {
  return [...features].flatMap((feature) => requirementsFor(feature, f).filter((r) => !r.done).map((r) => ({ ...r, feature })));
}

/** Public booking may open: online booking is on and has what it needs. */
export const canOpenBooking = (features: Set<Feature>, f: SetupFacts) => features.has("online_booking") && requirementsFor("online_booking", f).every((r) => r.done);
