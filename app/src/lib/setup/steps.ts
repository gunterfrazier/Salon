import type { SetupProfile } from "@/lib/features/catalog";

/** The owner setup wizard's steps, in order. */
export const STEPS = [
  { key: "type", label: "Business type", short: "Type" },
  { key: "profile", label: "Profile and branding", short: "Profile" },
  { key: "services", label: "Services and availability", short: "Services" },
  { key: "team", label: "Team and locations", short: "Team" },
  { key: "client", label: "Client experience", short: "Clients" },
  { key: "review", label: "Review and launch", short: "Launch" },
] as const;

export type StepKey = (typeof STEPS)[number]["key"];
export const isStep = (s: unknown): s is StepKey => STEPS.some((x) => x.key === s);

/** Draft answers kept with the wizard (not salon records). */
export interface SetupDraft {
  profile?: SetupProfile;
  /** A solo owner who wants team setup anyway. */
  teamOptIn?: boolean;
  /** Steps the owner chose to skip for now. */
  skipped?: StepKey[];
  /** Steps finished at least once. */
  done?: StepKey[];
  /** Created for a brand-new salon: public booking waits until the owner publishes it. */
  newSalon?: boolean;
  /** The owner chose online booking in step 1 (a new salon's booking opens at launch). */
  wantsBooking?: boolean;
  /** The owner has seen the wizard (it opens by itself only the first time). */
  seen?: boolean;
  /** Locations created from the wizard, by name, so a retry doesn't make another. */
  locations?: Record<string, string>;
}

export function cleanDraft(raw: unknown): SetupDraft {
  const d = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const steps = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter(isStep))] : undefined);
  const profile = d.profile === "solo" || d.profile === "team" || d.profile === "multi" ? d.profile : undefined;
  const locations = d.locations && typeof d.locations === "object" ? Object.fromEntries(Object.entries(d.locations as Record<string, unknown>).filter(([, v]) => typeof v === "string")) as Record<string, string> : undefined;
  return {
    profile,
    teamOptIn: d.teamOptIn === true || undefined,
    skipped: steps(d.skipped),
    done: steps(d.done),
    newSalon: d.newSalon === true || undefined,
    seen: d.seen === true || undefined,
    wantsBooking: typeof d.wantsBooking === "boolean" ? d.wantsBooking : undefined,
    locations,
  };
}

/** The steps this salon goes through: solo owners skip team setup unless they opt in. */
export function stepsFor(draft: SetupDraft): StepKey[] {
  const solo = (draft.profile ?? "solo") === "solo";
  return STEPS.map((s) => s.key).filter((k) => k !== "team" || !solo || draft.teamOptIn);
}

/** The step after this one (or the review). */
export function nextStep(draft: SetupDraft, from: StepKey): StepKey {
  const list = stepsFor(draft);
  const i = list.indexOf(from);
  return list[Math.min(list.length - 1, (i < 0 ? 0 : i) + 1)];
}

export function previousStep(draft: SetupDraft, from: StepKey): StepKey | null {
  const list = stepsFor(draft);
  const i = list.indexOf(from);
  return i > 0 ? list[i - 1] : null;
}

/** Where to return the owner: the step they were on, if it still applies, else the first not done. */
export function resumeStep(draft: SetupDraft, saved: unknown): StepKey {
  const list = stepsFor(draft);
  if (isStep(saved) && list.includes(saved)) return saved;
  return list.find((k) => !draft.done?.includes(k)) ?? "review";
}

/** Mark a step done (and not skipped), keeping the order stable. */
export function markDone(draft: SetupDraft, step: StepKey, skipped = false): SetupDraft {
  const done = new Set(draft.done ?? []);
  const skip = new Set(draft.skipped ?? []);
  if (skipped) {
    skip.add(step);
    done.delete(step);
  } else {
    done.add(step);
    skip.delete(step);
  }
  const order = (s: Set<StepKey>) => STEPS.map((x) => x.key).filter((k) => s.has(k));
  return { ...draft, done: order(done), skipped: order(skip) };
}
