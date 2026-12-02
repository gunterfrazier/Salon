import { describe, expect, it } from "vitest";
import { featuresForProfile, resolveFeatures, type Feature } from "../features/catalog";
import { canOpenBooking, outstanding } from "../features/readiness";
import { cleanWeeklyHours, openDays } from "../schedule/weekly";
import { cleanDraft, markDone, nextStep, previousStep, resumeStep, stepsFor, type SetupDraft, type StepKey } from "./steps";

/** Walk the wizard from the start, finishing (or skipping) each step. */
function walk(draft: SetupDraft, skip: StepKey[] = []): { draft: SetupDraft; visited: StepKey[] } {
  let d = draft;
  let step: StepKey = "type";
  const visited: StepKey[] = [];
  for (let i = 0; i < 10; i++) {
    visited.push(step);
    d = markDone(d, step, skip.includes(step));
    if (step === "review") break;
    step = nextStep(d, step);
  }
  return { draft: d, visited };
}

describe("setup steps", () => {
  it("skips team setup for solo owners unless they opt in", () => {
    expect(stepsFor({ profile: "solo" })).toEqual(["type", "profile", "services", "client", "review"]);
    expect(stepsFor({ profile: "solo", teamOptIn: true })).toContain("team");
    expect(stepsFor({ profile: "team" })).toContain("team");
    expect(stepsFor({})).not.toContain("team");
  });

  it("moves forward and back within the salon's steps", () => {
    expect(nextStep({ profile: "solo" }, "services")).toBe("client");
    expect(nextStep({ profile: "team" }, "services")).toBe("team");
    expect(nextStep({ profile: "team" }, "review")).toBe("review");
    expect(previousStep({ profile: "solo" }, "client")).toBe("services");
    expect(previousStep({ profile: "solo" }, "type")).toBeNull();
  });

  it("resumes where the owner was, or at the first unfinished step", () => {
    expect(resumeStep({ profile: "team" }, "team")).toBe("team");
    // Switched to solo: the team step no longer applies.
    expect(resumeStep({ profile: "solo", done: ["type", "profile"] }, "team")).toBe("services");
    expect(resumeStep({}, "nonsense")).toBe("type");
  });

  it("keeps done and skipped apart, and in order", () => {
    let d = markDone({}, "client", true);
    expect(d.skipped).toEqual(["client"]);
    d = markDone(d, "client");
    expect(d).toMatchObject({ done: ["client"], skipped: [] });
    d = markDone(markDone(d, "type"), "type");
    expect(d.done).toEqual(["type", "client"]);
  });

  it("cleans stored drafts", () => {
    expect(cleanDraft({ profile: "chain", done: ["type", "bogus", "type"], seen: "yes", locations: { a: "x", b: 2 } })).toEqual({ profile: undefined, teamOptIn: undefined, skipped: undefined, done: ["type"], newSalon: undefined, seen: undefined, wantsBooking: undefined, locations: { a: "x" } });
  });

  const sample = { bookableServices: 12, providers: 1, hasHours: true, depositMethods: 0 };
  const finish = (on: Feature[], facts = sample) => canOpenBooking(new Set(on), facts);

  it("takes a fresh solo salon to a bookable finish", () => {
    const { draft, visited } = walk({ profile: "solo", newSalon: true }, ["client"]);
    expect(visited).toEqual(["type", "profile", "services", "client", "review"]);
    expect(draft.skipped).toEqual(["client"]);
    const features = resolveFeatures(null, featuresForProfile("solo"));
    expect(finish([...features])).toBe(true);
  });

  it("takes a team salon through invites to launch", () => {
    const { visited } = walk({ profile: "team" });
    expect(visited).toContain("team");
    expect(finish(["online_booking"], { ...sample, providers: 0 })).toBe(false);
    expect(finish(["online_booking"], { ...sample, providers: 3 })).toBe(true);
  });

  it("takes a multi-location organization through locations", () => {
    expect(walk({ profile: "multi" }).visited).toEqual(["type", "profile", "services", "team", "client", "review"]);
    expect(featuresForProfile("multi").locations).toBe(true);
  });

  it("lets a walk-in-only salon finish with no bookable services", () => {
    const facts = { bookableServices: 0, providers: 0, hasHours: true, depositMethods: 0, walkinsOnly: true };
    expect(outstanding(["online_booking", "walkins"], facts)).toEqual([]);
  });

  it("checks weekly hours", () => {
    expect(cleanWeeklyHours({ mon: ["09:00", "17:00"], tue: null })).toMatchObject({ ok: true, hours: { mon: ["09:00", "17:00"], tue: null, sun: null } });
    expect(cleanWeeklyHours({ mon: ["17:00", "09:00"] })).toEqual({ ok: false, error: "Monday: opening must be before closing." });
    expect(cleanWeeklyHours({ fri: ["9", "17:00"] })).toEqual({ ok: false, error: "Check the hours for Friday." });
    expect(openDays({ mon: ["09:00", "17:00"], tue: null })).toBe(1);
  });
});
