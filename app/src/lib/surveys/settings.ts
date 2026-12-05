/**
 * A salon's survey settings: on or off, who gets it, how it's sent, and the
 * thank-you reward. Stored in businesses.survey_settings.
 */
import { cleanSurveyQuestions, type SurveyQuestions } from "./questions";

export type RewardKind = "percent" | "amount" | "service" | "product" | "giftcard";

export interface SurveyReward {
  enabled: boolean;
  kind: RewardKind;
  /** percent 1–100, or cents for amount/gift card. */
  value: number;
  /** For a free add-on service or retail item. */
  serviceId: string | null;
  productId: string | null;
  /** Days the reward can be used. */
  expireDays: number;
}

export interface SurveyRules {
  /** "every" visit, or only visits that match the rules below. */
  send: "every" | "match";
  /** Visits with any of these services (empty: any service). */
  serviceIds: string[];
  newClients: boolean;
  rebooked: boolean;
  notRebooked: boolean;
}

export interface SurveySettings {
  enabled: boolean;
  channels: ("sms" | "email")[];
  afterHours: number;
  /** Don't ask the same client again within this many days. */
  minDaysBetween: number;
  /** Days the link works. */
  expireDays: number;
  rules: SurveyRules;
  reward: SurveyReward;
  questions: SurveyQuestions;
}

export const DEFAULT_SURVEY: SurveySettings = {
  enabled: false,
  channels: ["sms", "email"],
  afterHours: 2,
  minDaysBetween: 30,
  expireDays: 14,
  rules: { send: "every", serviceIds: [], newClients: false, rebooked: false, notRebooked: false },
  reward: { enabled: false, kind: "percent", value: 10, serviceId: null, productId: null, expireDays: 90 },
  questions: { off: [], on: [], custom: [], welcome: "" },
};

const UUID = /^[0-9a-f-]{36}$/i;
const int = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};

export function surveySettings(raw: unknown): SurveySettings {
  const r = (raw ?? {}) as Partial<SurveySettings>;
  const rules = (r.rules ?? {}) as Partial<SurveyRules>;
  const rw = (r.reward ?? {}) as Partial<SurveyReward>;
  const kind: RewardKind = (["percent", "amount", "service", "product", "giftcard"] as const).includes(rw.kind as RewardKind) ? (rw.kind as RewardKind) : "percent";
  const channels = (Array.isArray(r.channels) ? r.channels : DEFAULT_SURVEY.channels).filter((c): c is "sms" | "email" => c === "sms" || c === "email");
  return {
    enabled: r.enabled === true,
    channels: channels.length ? [...new Set(channels)] : ["sms"],
    afterHours: int(r.afterHours, 0, 72, DEFAULT_SURVEY.afterHours),
    minDaysBetween: int(r.minDaysBetween, 0, 365, DEFAULT_SURVEY.minDaysBetween),
    expireDays: int(r.expireDays, 1, 60, DEFAULT_SURVEY.expireDays),
    rules: {
      send: rules.send === "match" ? "match" : "every",
      serviceIds: [...new Set((Array.isArray(rules.serviceIds) ? rules.serviceIds : []).filter((s): s is string => typeof s === "string" && UUID.test(s)))].slice(0, 100),
      newClients: rules.newClients === true,
      rebooked: rules.rebooked === true,
      notRebooked: rules.notRebooked === true,
    },
    reward: {
      enabled: rw.enabled === true,
      kind,
      value: kind === "percent" ? int(rw.value, 1, 100, 10) : kind === "amount" || kind === "giftcard" ? int(rw.value, 100, 50000, 1000) : 0,
      serviceId: kind === "service" && typeof rw.serviceId === "string" && UUID.test(rw.serviceId) ? rw.serviceId : null,
      productId: kind === "product" && typeof rw.productId === "string" && UUID.test(rw.productId) ? rw.productId : null,
      expireDays: int(rw.expireDays, 7, 365, 90),
    },
    questions: cleanSurveyQuestions(r.questions),
  };
}

/** What a salon typed, checked; a plain-language problem or the settings. */
export function checkSurveySettings(raw: unknown): { ok: true; value: SurveySettings } | { ok: false; error: string } {
  const s = surveySettings(raw);
  const r = s.rules;
  if (s.rules.send === "match" && !r.serviceIds.length && !r.newClients && !r.rebooked && !r.notRebooked) return { ok: false, error: "Pick at least one rule for who gets the survey, or send it after every visit." };
  if (s.reward.enabled && s.reward.kind === "service" && !s.reward.serviceId) return { ok: false, error: "Pick the free add-on service for the reward." };
  if (s.reward.enabled && s.reward.kind === "product" && !s.reward.productId) return { ok: false, error: "Pick the free product for the reward." };
  return { ok: true, value: s };
}

export interface SendFacts {
  serviceIds: string[];
  /** This was the client's first completed visit. */
  newClient: boolean;
  /** They have a future appointment booked. */
  rebooked: boolean;
  /** Days since they were last sent a survey (null: never). */
  daysSinceLast: number | null;
  /** They can be reached on a chosen channel. */
  reachable: boolean;
}

/**
 * Whether this visit gets a survey. With "match", a visit gets it when it fits
 * the services picked (if any) AND any one of the client rules picked (if any).
 */
export function shouldSend(s: SurveySettings, f: SendFacts): boolean {
  if (!s.enabled || !f.reachable) return false;
  if (f.daysSinceLast !== null && f.daysSinceLast < s.minDaysBetween) return false;
  if (s.rules.send === "every") return true;
  const r = s.rules;
  const svcOk = !r.serviceIds.length || f.serviceIds.some((id) => r.serviceIds.includes(id));
  const who = [r.newClients && f.newClient, r.rebooked && f.rebooked, r.notRebooked && !f.rebooked];
  const anyWho = r.newClients || r.rebooked || r.notRebooked;
  return svcOk && (!anyWho || who.some(Boolean));
}

/** "10% off your next visit", "A free Deep Conditioning"… */
export function rewardText(r: SurveyReward, names: { service?: string | null; product?: string | null } = {}): string {
  const dollars = (c: number) => `$${(c / 100).toFixed(c % 100 ? 2 : 0)}`;
  if (r.kind === "percent") return `${r.value}% off your next visit`;
  if (r.kind === "amount") return `${dollars(r.value)} off your next visit`;
  if (r.kind === "giftcard") return `a ${dollars(r.value)} gift card`;
  if (r.kind === "service") return `a free ${names.service ?? "add-on service"} at your next visit`;
  return `a free ${names.product ?? "product"} at your next visit`;
}
