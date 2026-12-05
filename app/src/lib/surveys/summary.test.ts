import { describe, expect, it } from "vitest";
import { cleanSurveyQuestions, NA, surveyFor } from "./questions";
import { headline, questionStats } from "./summary";

const questions = surveyFor(cleanSurveyQuestions({}), { quiet: false });
const r = (answers: Record<string, unknown>, extra = {}) => ({ answers: answers as never, questions, ...extra });

describe("survey results", () => {
  const resps = [
    r({ s_parking: 4, s_overall: 5, t_again: "Definitely", o_return: "Already booked", o_contact: true, s_improve: "More parking", a_how: "Phone or text" }, { salonScore: 5, stylistScore: 5, nps: 10 }),
    r({ s_parking: NA, s_overall: 3, t_again: "No", o_return: "Probably", o_contact: false }, { salonScore: 3, stylistScore: 2, nps: 6 }),
  ];

  it("averages ratings without counting 'doesn't apply', counts choices, keeps write-ins, and leaves out app questions", () => {
    const s = questionStats(resps, { salon: "Intensity" });
    const by = (k: string) => s.find((x) => x.key === k)!;
    expect(by("s_parking")).toMatchObject({ count: 1, na: 1, avg: 4 });
    expect(by("s_overall")).toMatchObject({ avg: 4, label: "Overall, how would you rate Intensity?" });
    expect(by("t_again").dist.find((d) => d.answer === "Definitely")!.count).toBe(1);
    expect(by("o_contact").dist).toEqual([{ answer: "Yes", count: 1 }, { answer: "No", count: 1 }]);
    expect(by("s_improve").texts).toEqual(["More parking"]);
    expect(s.some((x) => x.section === "app")).toBe(false);
  });

  it("gives the headline numbers", () => {
    expect(headline(resps, 4)).toEqual({ sent: 4, completed: 2, rate: 50, salon: 4, stylist: 3.5, nps: 0, back: 100, again: 50 });
    expect(headline([], 0)).toMatchObject({ rate: null, salon: null, nps: null });
  });
});
