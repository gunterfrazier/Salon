/** Support tickets: topics, priorities, statuses, reply-time goals and cleaning what people type. */

export const TOPICS = [
  { key: "booking", label: "Booking and the calendar" },
  { key: "payments", label: "Payments and checkout" },
  { key: "messages", label: "Texts and emails to clients" },
  { key: "devices", label: "Devices, kiosks and printers" },
  { key: "orders", label: "Supply orders" },
  { key: "billing", label: "My Chairvana bill" },
  { key: "account", label: "Logins and my team" },
  { key: "bug", label: "Something isn't working" },
  { key: "idea", label: "An idea or request" },
  { key: "other", label: "Something else" },
] as const;
export type Topic = (typeof TOPICS)[number]["key"];
export const topicLabel = (t: string) => TOPICS.find((x) => x.key === t)?.label ?? "Something else";

export const PRIORITIES = [
  { key: "urgent", label: "Urgent", goalHours: 1, help: "Can't book, check out or open the app" },
  { key: "high", label: "High", goalHours: 4, help: "A main feature isn't working" },
  { key: "normal", label: "Normal", goalHours: 24, help: "A question or a problem with a workaround" },
  { key: "low", label: "Low", goalHours: 72, help: "An idea or a small thing" },
] as const;
export type Priority = (typeof PRIORITIES)[number]["key"];
export const priorityOf = (p: string) => PRIORITIES.find((x) => x.key === p) ?? PRIORITIES[2];

export const STATUSES = [
  { key: "new", label: "New", salon: "Sent" },
  { key: "open", label: "Open", salon: "We're on it" },
  { key: "waiting", label: "Waiting on the salon", salon: "Waiting for your reply" },
  { key: "solved", label: "Solved", salon: "Solved" },
  { key: "closed", label: "Closed", salon: "Closed" },
] as const;
export type Status = (typeof STATUSES)[number]["key"];
export const statusOf = (s: string) => STATUSES.find((x) => x.key === s) ?? STATUSES[0];

const clip = (s: unknown, n: number) => String(s ?? "").trim().slice(0, n);

/** A new ticket as a salon typed it. Urgent is set by what they pick; HQ can change it. */
export function cleanNewTicket(raw: { topic?: unknown; subject?: unknown; body?: unknown; urgent?: unknown; pageUrl?: unknown }) {
  const topic = (TOPICS.some((t) => t.key === raw.topic) ? raw.topic : "other") as Topic;
  const subject = clip(raw.subject, 160).replace(/\s+/g, " ");
  const body = clip(raw.body, 10000);
  if (!subject) return { ok: false as const, error: "Add a short subject." };
  if (body.length < 5) return { ok: false as const, error: "Tell us a little about what's happening." };
  const priority: Priority = raw.urgent === true ? "urgent" : topic === "bug" ? "high" : topic === "idea" ? "low" : "normal";
  const pageUrl = typeof raw.pageUrl === "string" && /^\/[\w\-/?=&.%]*$/.test(raw.pageUrl) ? raw.pageUrl.slice(0, 300) : null;
  return { ok: true as const, value: { topic, subject, body, priority, pageUrl } };
}

export const cleanReply = (body: unknown) => {
  const b = clip(body, 10000);
  return b ? { ok: true as const, body: b } : { ok: false as const, error: "Write a reply first." };
};

/** When the first reply is due, and whether it's late. Goals run on clock hours. */
export function firstReplyDue(t: { priority: string; created_at: string; first_response_at: string | null }, now = new Date()) {
  const due = new Date(new Date(t.created_at).getTime() + priorityOf(t.priority).goalHours * 3_600_000);
  return { due, late: !t.first_response_at && now > due, minutesLeft: Math.round((due.getTime() - now.getTime()) / 60_000) };
}

const RANK: Record<string, number> = { urgent: 0, high: 1, normal: 2, low: 3 };
/** The queue order: late first, then priority, then oldest. */
export function queueOrder<T extends { priority: string; created_at: string; first_response_at: string | null }>(list: T[], now = new Date()): T[] {
  return [...list].sort((a, b) => {
    const la = firstReplyDue(a, now).late ? 0 : 1, lb = firstReplyDue(b, now).late ? 0 : 1;
    return la - lb || (RANK[a.priority] ?? 2) - (RANK[b.priority] ?? 2) || a.created_at.localeCompare(b.created_at);
  });
}

export const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_-]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);

export function cleanArticle(raw: { title?: unknown; slug?: unknown; summary?: unknown; body?: unknown; topic?: unknown; published?: unknown }) {
  const title = clip(raw.title, 140).replace(/\s+/g, " ");
  if (!title) return { ok: false as const, error: "Give the article a title." };
  const slug = slugify(clip(raw.slug, 80) || title);
  if (!slug) return { ok: false as const, error: "Give the article a web address made of letters and numbers." };
  const topic = TOPICS.some((t) => t.key === raw.topic) ? (raw.topic as string) : "other";
  return { ok: true as const, value: { title, slug, summary: clip(raw.summary, 300), body: clip(raw.body, 30000), topic, published: raw.published === true } };
}

/** Plain-text search over articles: every word must appear in the title, summary or body. */
export function searchArticles<T extends { title: string; summary: string; body: string }>(list: T[], q: string): T[] {
  const words = q.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
  if (!words.length) return list;
  return list
    .map((a) => {
      const hay = `${a.title} ${a.summary} ${a.body}`.toLowerCase();
      if (!words.every((w) => hay.includes(w))) return null;
      return { a, score: words.filter((w) => a.title.toLowerCase().includes(w)).length };
    })
    .filter((x): x is { a: T; score: number } => !!x)
    .sort((x, y) => y.score - x.score)
    .map((x) => x.a);
}
