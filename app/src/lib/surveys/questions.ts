/**
 * Client surveys: the question bank, a salon's survey (which questions are on,
 * plus its own), and checking answers.
 *
 * Built from how service and retail surveys work best: one tap per question on
 * a phone, "Doesn't apply" wherever a question might not fit, a few required
 * anchor questions (salon, stylist, recommend), follow-up boxes, and a reward
 * that's the same for everyone and never depends on the answers.
 *
 * Sections: the salon, the stylist (feeds evaluations), the overall visit,
 * and the app. App answers go to Chairvana only; the salon never sees them.
 */

export type SectionKey = "salon" | "stylist" | "overall" | "app";
export type QType = "rating" | "nps" | "choice" | "yesno" | "text";

export interface Question {
  key: string;
  section: SectionKey;
  type: QType;
  /** {stylist}, {salon} and {services} are filled in for the client. */
  label: string;
  help?: string;
  /** For "choice": the answers, best first. */
  options?: string[];
  /** A "Doesn't apply" button (e.g. parking for someone who walked). */
  na?: boolean;
  /** Must be answered to finish (and get any reward). */
  required?: boolean;
  /** Can't be turned off (required anchors and the app section). */
  locked?: boolean;
  /** Only asked when the visit was booked as a quiet visit. */
  quietOnly?: boolean;
  /** Only asked when the client said how they booked online. */
  onlineOnly?: boolean;
  /** A salon's own question. */
  custom?: boolean;
  /** Off until the salon turns it on. */
  offByDefault?: boolean;
}

export const SECTIONS: { key: SectionKey; title: string; intro: string }[] = [
  { key: "salon", title: "The salon", intro: "From parking to checkout: how was {salon}?" },
  { key: "stylist", title: "Your stylist", intro: "How was your time with {stylist}?" },
  { key: "overall", title: "Your overall experience", intro: "The whole visit, start to finish." },
  { key: "app", title: "Booking and the app", intro: "These answers go to Chairvana, the booking app {salon} uses, so we can make it better. The salon doesn't see them." },
];

const WAIT = ["Right on time", "A few minutes", "10 to 20 minutes", "More than 20 minutes"];

export const BANK: Question[] = [
  // The salon
  { key: "s_parking", section: "salon", type: "rating", label: "Parking", na: true },
  { key: "s_access", section: "salon", type: "rating", label: "Finding and getting into the salon", help: "Signs, entrance, steps and accessibility", na: true },
  { key: "s_greeting", section: "salon", type: "rating", label: "How you were greeted when you arrived" },
  { key: "s_wait", section: "salon", type: "choice", label: "How long did you wait past your appointment time?", options: WAIT, na: true },
  { key: "s_clean", section: "salon", type: "rating", label: "Cleanliness", help: "Stations, shampoo area and restrooms" },
  { key: "s_appearance", section: "salon", type: "rating", label: "The look and feel of the salon" },
  { key: "s_comfort", section: "salon", type: "rating", label: "Comfort", help: "Temperature, music, noise and seating" },
  { key: "s_professional", section: "salon", type: "rating", label: "Professionalism of the team" },
  { key: "s_staff", section: "salon", type: "rating", label: "Your interactions with the rest of the team", help: "Front desk, assistants and anyone else who helped", na: true },
  { key: "s_retail", section: "salon", type: "rating", label: "Retail product selection", na: true },
  { key: "s_retail_price", section: "salon", type: "rating", label: "Retail product pricing", na: true },
  { key: "s_value", section: "salon", type: "rating", label: "Value for the price of your services" },
  { key: "s_overall", section: "salon", type: "rating", label: "Overall, how would you rate {salon}?", required: true, locked: true },
  { key: "s_improve", section: "salon", type: "text", label: "What's one thing the salon could do better?" },

  // The stylist
  { key: "t_overall", section: "stylist", type: "rating", label: "Overall, how was your experience with {stylist}?", required: true, locked: true },
  { key: "t_consult", section: "stylist", type: "rating", label: "Listened and understood what you wanted" },
  { key: "t_result", section: "stylist", type: "rating", label: "How happy are you with your {services}?" },
  { key: "t_expectation", section: "stylist", type: "choice", label: "Did your service meet your expectations?", options: ["Went beyond them", "Met them", "Partly", "Didn't meet them"] },
  { key: "t_communication", section: "stylist", type: "rating", label: "Communication", help: "Explained the plan, the products and how to care for it at home" },
  { key: "t_timing", section: "stylist", type: "rating", label: "Kept to your appointment time" },
  { key: "t_quiet", section: "stylist", type: "choice", label: "You asked for a quiet visit. Was that honored?", options: ["Yes", "Mostly", "No"], quietOnly: true },
  { key: "t_homecare", section: "stylist", type: "choice", label: "Did {stylist} recommend products or home care that suit you?", options: ["Yes, helpful", "Yes, but too pushy", "No, but I'd have liked that", "No, and that's fine"] },
  { key: "t_again", section: "stylist", type: "choice", label: "Would you book with {stylist} again?", options: ["Definitely", "Probably", "Not sure", "No"] },
  { key: "t_note", section: "stylist", type: "text", label: "Anything you'd like {stylist} to know?" },

  // Overall
  { key: "o_nps", section: "overall", type: "nps", label: "How likely are you to recommend {salon} to a friend?", required: true, locked: true },
  { key: "o_return", section: "overall", type: "choice", label: "Will you be back?", options: ["Already booked", "Definitely", "Probably", "Not sure", "No"] },
  { key: "o_love", section: "overall", type: "text", label: "What did you love most about your visit?" },
  { key: "o_better", section: "overall", type: "text", label: "What would make your next visit even better?" },
  { key: "o_found", section: "overall", type: "choice", label: "How did you first hear about {salon}?", options: ["A friend or family member", "Google or Maps", "Social media", "Walked or drove by", "Chairvana", "Other"], offByDefault: true },
  { key: "o_contact", section: "overall", type: "yesno", label: "May the salon contact you about your answers?" },

  // The app (Chairvana only)
  { key: "a_how", section: "app", type: "choice", label: "How did you book this visit?", options: ["Online or in the app", "Phone or text", "In person", "Walked in", "Someone booked for me"], locked: true },
  { key: "a_booking", section: "app", type: "rating", label: "How easy was booking online?", onlineOnly: true, locked: true },
  { key: "a_messages", section: "app", type: "rating", label: "Reminders and messages before your visit", na: true, locked: true },
  { key: "a_checkout", section: "app", type: "rating", label: "How easy was checking out and paying?", na: true, locked: true },
  { key: "a_overall", section: "app", type: "rating", label: "Overall, how would you rate the booking app?", na: true, locked: true },
  { key: "a_better", section: "app", type: "text", label: "How could booking, reminders or checkout be better?", locked: true },
];

export const RATING_LABELS = ["Poor", "Fair", "Good", "Very good", "Excellent"];
export const NA = "na";

export interface CustomQuestion {
  id: string;
  section: "salon" | "stylist" | "overall";
  type: "rating" | "yesno" | "text" | "choice";
  label: string;
  options?: string[];
}

export interface SurveyQuestions {
  /** Bank questions turned off. */
  off: string[];
  /** Bank questions that are off by default, turned on. */
  on: string[];
  custom: CustomQuestion[];
  /** A short note at the top, from the salon. */
  welcome: string;
}

const clip = (s: unknown, n: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const bankByKey = new Map(BANK.map((q) => [q.key, q]));
export const bankQuestion = (k: string) => bankByKey.get(k);

export function cleanSurveyQuestions(raw: unknown): SurveyQuestions {
  const r = (raw ?? {}) as Partial<SurveyQuestions>;
  const keys = (v: unknown) => [...new Set((Array.isArray(v) ? v : []).filter((k): k is string => typeof k === "string" && !!bankByKey.get(k) && !bankByKey.get(k)!.locked))];
  const custom = (Array.isArray(r.custom) ? r.custom : [])
    .map((c, i): CustomQuestion => {
      const type = (["rating", "yesno", "text", "choice"] as const).includes(c?.type) ? c.type : "rating";
      const options = type === "choice" ? (Array.isArray(c?.options) ? c.options : []).map((o) => clip(o, 60)).filter(Boolean).slice(0, 8) : undefined;
      return {
        id: /^[a-z0-9]{1,16}$/.test(String(c?.id ?? "")) ? String(c.id) : `c${i + 1}`,
        section: (["salon", "stylist", "overall"] as const).includes(c?.section) ? c.section : "overall",
        type: type === "choice" && (options?.length ?? 0) < 2 ? "rating" : type,
        label: clip(c?.label, 160),
        ...(type === "choice" && (options?.length ?? 0) >= 2 ? { options } : {}),
      };
    })
    .filter((c) => c.label)
    .slice(0, 12);
  const ids = new Set<string>();
  for (const c of custom) {
    while (ids.has(c.id)) c.id = `${c.id}x`.slice(-16);
    ids.add(c.id);
  }
  return { off: keys(r.off), on: keys(r.on), custom, welcome: clip(r.welcome, 300) };
}

export interface VisitFacts {
  quiet: boolean;
}

/** The questions a client gets for one visit, in order, with the salon's choices applied. */
export function surveyFor(q: SurveyQuestions, v: VisitFacts): Question[] {
  const out: Question[] = [];
  for (const s of SECTIONS) {
    for (const b of BANK) {
      if (b.section !== s.key) continue;
      if (b.quietOnly && !v.quiet) continue;
      const on = b.locked || (b.offByDefault ? q.on.includes(b.key) : !q.off.includes(b.key));
      if (!on) continue;
      out.push(b);
    }
    if (s.key !== "app") {
      const customs = q.custom.filter((c) => c.section === s.key).map((c): Question => ({ key: `x_${c.id}`, section: c.section, type: c.type, label: c.label, options: c.options, custom: true, na: c.type === "rating" }));
      const firstText = out.findIndex((x) => x.section === s.key && x.type === "text");
      if (firstText >= 0) out.splice(firstText, 0, ...customs);
      else out.push(...customs);
    }
  }
  return out;
}

export type Answer = number | string | boolean | null;
export type Answers = Record<string, Answer>;

/** Keeps only valid answers to the questions asked. */
export function cleanAnswers(questions: Question[], raw: unknown): Answers {
  const a = (raw ?? {}) as Record<string, unknown>;
  const out: Answers = {};
  for (const q of questions) {
    const v = a[q.key];
    if (v === undefined || v === null || v === "") continue;
    if (q.na && v === NA) out[q.key] = NA;
    else if (q.type === "rating" && Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 5) out[q.key] = v as number;
    else if (q.type === "nps" && Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 10) out[q.key] = v as number;
    else if (q.type === "choice" && typeof v === "string" && q.options?.includes(v)) out[q.key] = v;
    else if (q.type === "yesno" && typeof v === "boolean") out[q.key] = v;
    else if (q.type === "text" && typeof v === "string" && v.trim()) out[q.key] = v.trim().slice(0, 2000);
  }
  return out;
}

/** The required questions still unanswered (labels), for one section or all. */
export function missingRequired(questions: Question[], answers: Answers, section?: SectionKey): Question[] {
  return questions.filter((q) => q.required && (!section || q.section === section) && (answers[q.key] === undefined || answers[q.key] === null));
}

/** App answers (Chairvana's) apart from the salon's. */
export function splitAnswers(answers: Answers): { salon: Answers; app: Answers } {
  const salon: Answers = {};
  const app: Answers = {};
  for (const [k, v] of Object.entries(answers)) (k.startsWith("a_") ? app : salon)[k] = v;
  return { salon, app };
}

export function fillLabel(label: string, vars: { stylist?: string | null; salon?: string | null; services?: string | null }): string {
  return label
    .replace(/\{stylist\}/g, vars.stylist || "your stylist")
    .replace(/\{salon\}/g, vars.salon || "the salon")
    .replace(/\{services\}/g, vars.services || "service");
}

/** Net Promoter Score from 0–10 answers: % promoters (9–10) minus % detractors (0–6). */
export function nps(scores: number[]): number | null {
  if (!scores.length) return null;
  const pro = scores.filter((s) => s >= 9).length;
  const det = scores.filter((s) => s <= 6).length;
  return Math.round(((pro - det) / scores.length) * 100);
}
