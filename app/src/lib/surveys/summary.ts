/** Survey results: per-question averages and answer counts, and headline numbers. */
import { fillLabel, NA, nps, SECTIONS, type Answers, type Question, type SectionKey } from "./questions";

export interface Resp {
  answers: Answers;
  questions: Question[];
  salonScore?: number | null;
  stylistScore?: number | null;
  nps?: number | null;
}

export interface QuestionStat {
  key: string;
  section: SectionKey;
  type: Question["type"];
  label: string;
  /** Answered (not counting "doesn't apply"). */
  count: number;
  na: number;
  /** Ratings: 1–5 average. NPS: the score. */
  avg: number | null;
  /** Choice and yes/no: how many picked each answer, in the question's order. */
  dist: { answer: string; count: number }[];
  /** Write-ins, newest first (when responses are newest first). */
  texts: string[];
}

const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);

export function questionStats(resps: Resp[], vars: { salon?: string; stylist?: string } = {}, sections: SectionKey[] = ["salon", "stylist", "overall"]): QuestionStat[] {
  const order: Question[] = [];
  const seen = new Set<string>();
  for (const r of resps) for (const q of r.questions) if (!seen.has(q.key) && sections.includes(q.section)) { seen.add(q.key); order.push(q); }
  const sectionRank = (s: SectionKey) => SECTIONS.findIndex((x) => x.key === s);
  order.sort((a, b) => sectionRank(a.section) - sectionRank(b.section));
  return order.map((q) => {
    const vals = resps.map((r) => r.answers[q.key]).filter((v) => v !== undefined && v !== null);
    const real = vals.filter((v) => v !== NA);
    const nums = real.filter((v): v is number => typeof v === "number");
    const dist = q.type === "choice" ? (q.options ?? []).map((o) => ({ answer: o, count: real.filter((v) => v === o).length }))
      : q.type === "yesno" ? [{ answer: "Yes", count: real.filter((v) => v === true).length }, { answer: "No", count: real.filter((v) => v === false).length }] : [];
    return {
      key: q.key,
      section: q.section,
      type: q.type,
      label: fillLabel(q.label, { stylist: vars.stylist ?? "the stylist", salon: vars.salon ?? "the salon", services: "service" }),
      count: real.length,
      na: vals.length - real.length,
      avg: q.type === "rating" ? avg(nums) : q.type === "nps" ? nps(nums) : null,
      dist,
      texts: q.type === "text" ? real.filter((v): v is string => typeof v === "string").slice(0, 50) : [],
    };
  });
}

export interface Headline {
  sent: number;
  completed: number;
  /** Completed out of sent, 0–100. */
  rate: number | null;
  salon: number | null;
  stylist: number | null;
  nps: number | null;
  /** "Will you be back?": already booked, definitely or probably, 0–100. */
  back: number | null;
  /** "Book with them again?": definitely or probably, 0–100. */
  again: number | null;
}

const pctOf = (resps: Resp[], key: string, yes: string[]) => {
  const a = resps.map((r) => r.answers[key]).filter((v): v is string => typeof v === "string" && v !== NA);
  return a.length ? Math.round((a.filter((v) => yes.includes(v)).length / a.length) * 100) : null;
};

export function headline(resps: Resp[], sent: number): Headline {
  const scores = (f: (r: Resp) => number | null | undefined) => resps.map(f).filter((x): x is number => typeof x === "number");
  return {
    sent,
    completed: resps.length,
    rate: sent ? Math.round((resps.length / sent) * 100) : null,
    salon: avg(scores((r) => r.salonScore)),
    stylist: avg(scores((r) => r.stylistScore)),
    nps: nps(scores((r) => r.nps)),
    back: pctOf(resps, "o_return", ["Already booked", "Definitely", "Probably"]),
    again: pctOf(resps, "t_again", ["Definitely", "Probably"]),
  };
}
