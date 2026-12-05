import { describe, expect, it } from "vitest";
import { BANK, cleanAnswers, cleanSurveyQuestions, fillLabel, missingRequired, NA, nps, splitAnswers, surveyFor } from "./questions";
import { checkSurveySettings, DEFAULT_SURVEY, rewardText, shouldSend, surveySettings } from "./settings";

const q0 = cleanSurveyQuestions({});

describe("the survey a client gets", () => {
  it("has all four sections, asks about quiet visits only when one was booked, and keeps app questions", () => {
    const loud = surveyFor(q0, { quiet: false });
    expect(new Set(loud.map((q) => q.section))).toEqual(new Set(["salon", "stylist", "overall", "app"]));
    expect(loud.some((q) => q.key === "t_quiet")).toBe(false);
    expect(surveyFor(q0, { quiet: true }).some((q) => q.key === "t_quiet")).toBe(true);
    expect(loud.some((q) => q.key === "o_found")).toBe(false);
  });

  it("lets the salon turn questions off and add its own, but not remove anchors or app questions", () => {
    const q = cleanSurveyQuestions({ off: ["s_parking", "s_overall", "a_booking", "nope"], on: ["o_found"], custom: [{ id: "c1", section: "stylist", type: "rating", label: " Blowout finish " }, { section: "salon", type: "choice", label: "Drink?", options: ["Coffee"] }, { label: "" }] });
    expect(q.off).toEqual(["s_parking"]);
    const s = surveyFor(q, { quiet: false });
    const keys = s.map((x) => x.key);
    expect(keys).not.toContain("s_parking");
    expect(keys).toContain("s_overall");
    expect(keys).toContain("a_booking");
    expect(keys).toContain("o_found");
    // Custom questions sit before the section's write-in box; a choice with one option becomes a rating.
    expect(keys.indexOf("x_c1")).toBe(keys.indexOf("t_note") - 1);
    expect(s.find((x) => x.key === "x_c2")).toMatchObject({ type: "rating", label: "Drink?" });
  });
});

describe("answers", () => {
  const qs = surveyFor(q0, { quiet: false });
  it("keeps only valid answers and knows what's still required", () => {
    const a = cleanAnswers(qs, { s_overall: 5, s_parking: NA, s_clean: 9, t_expectation: "Met them", t_again: "Maybe?", o_nps: 10, o_contact: true, s_improve: "  More coffee ", a_how: "Phone or text", junk: 1 });
    expect(a).toEqual({ s_overall: 5, s_parking: NA, t_expectation: "Met them", o_nps: 10, o_contact: true, s_improve: "More coffee", a_how: "Phone or text" });
    expect(missingRequired(qs, a).map((q) => q.key)).toEqual(["t_overall"]);
    expect(splitAnswers(a).app).toEqual({ a_how: "Phone or text" });
    expect(splitAnswers(a).salon).not.toHaveProperty("a_how");
  });

  it("fills names into questions and scores recommend answers", () => {
    expect(fillLabel(BANK.find((q) => q.key === "t_overall")!.label, { stylist: "Kim" })).toBe("Overall, how was your experience with Kim?");
    expect(nps([10, 9, 8, 6, 3])).toBe(0);
    expect(nps([10, 10, 7])).toBe(67);
    expect(nps([])).toBeNull();
  });
});

describe("who gets it", () => {
  const on = { ...DEFAULT_SURVEY, enabled: true };
  const f = { serviceIds: ["a"], newClient: false, rebooked: true, daysSinceLast: null, reachable: true };
  it("is off until turned on, and doesn't pester", () => {
    expect(shouldSend(DEFAULT_SURVEY, f)).toBe(false);
    expect(shouldSend(on, f)).toBe(true);
    expect(shouldSend(on, { ...f, daysSinceLast: 10 })).toBe(false);
    expect(shouldSend(on, { ...f, reachable: false })).toBe(false);
  });

  it("matches services and client rules", () => {
    const match = (rules: object) => ({ ...on, rules: { ...on.rules, send: "match" as const, ...rules } });
    expect(shouldSend(match({ serviceIds: ["b"] }), f)).toBe(false);
    expect(shouldSend(match({ serviceIds: ["a", "b"] }), f)).toBe(true);
    expect(shouldSend(match({ newClients: true }), f)).toBe(false);
    expect(shouldSend(match({ newClients: true, rebooked: true }), f)).toBe(true);
    expect(shouldSend(match({ notRebooked: true }), f)).toBe(false);
    expect(shouldSend(match({ serviceIds: ["a"], notRebooked: true }), { ...f, rebooked: false })).toBe(true);
  });

  it("checks settings and describes rewards", () => {
    expect(checkSurveySettings({ enabled: true, rules: { send: "match" } })).toMatchObject({ ok: false });
    expect(checkSurveySettings({ enabled: true, reward: { enabled: true, kind: "service" } })).toMatchObject({ ok: false });
    expect(surveySettings({ reward: { kind: "amount", value: 5 } }).reward.value).toBe(100);
    expect(rewardText(surveySettings({ reward: { kind: "percent", value: 15 } }).reward)).toBe("15% off your next visit");
    expect(rewardText(surveySettings({ reward: { kind: "giftcard", value: 1000 } }).reward)).toBe("a $10 gift card");
    expect(rewardText({ ...DEFAULT_SURVEY.reward, kind: "service" }, { service: "Deep Conditioning" })).toBe("a free Deep Conditioning at your next visit");
  });
});
