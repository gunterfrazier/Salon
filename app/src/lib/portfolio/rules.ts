/**
 * Portfolio stories: a featured look with the story behind it. Pure rules for
 * web addresses, cleaning what staff type, and when a story may be public.
 */

export function storySlug(title: string): string {
  const base = title.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50).replace(/-+$/, "");
  return base || "look";
}

/** "gloss-refresh", taken → "gloss-refresh-2", and so on. */
export function freeSlug(base: string, taken: Set<string>): string {
  if (!taken.has(base)) return base;
  for (let i = 2; i < 1000; i++) if (!taken.has(`${base}-${i}`)) return `${base}-${i}`;
  return `${base}-${Date.now().toString(36)}`;
}

const text = (v: unknown, max: number) => {
  const s = String(v ?? "").replace(/\r\n?/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  return s ? s.slice(0, max) : null;
};

export interface StoryInput {
  title: string;
  subtitle: string | null;
  goal: string | null;
  approach: string | null;
  aftercare: string | null;
}

export function cleanStoryText(raw: Record<string, unknown>): { ok: true; value: StoryInput } | { ok: false; error: string } {
  const line = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max) || null;
  const title = line(raw.title, 100);
  if (!title) return { ok: false, error: "Give the look a title, e.g. “Dimensional brunette gloss”." };
  return { ok: true, value: { title, subtitle: line(raw.subtitle, 160), goal: text(raw.goal, 600), approach: text(raw.approach, 1200), aftercare: text(raw.aftercare, 600) } };
}

/** A story goes public only with an after photo and the client's OK on record, not withdrawn. */
export function publishBlocker(s: { afterPath: string | null; consentAt: string | null; consentWithdrawnAt: string | null }): string | null {
  if (!s.afterPath) return "Add the after photo first.";
  if (s.consentWithdrawnAt) return "The client withdrew their OK. This story can't be published again.";
  if (!s.consentAt) return "Record the client's OK to show this look publicly first.";
  return null;
}

export type StoryState = "draft" | "published" | "withdrawn";
export const storyState = (s: { publishedAt: string | null; consentWithdrawnAt: string | null }): StoryState =>
  s.consentWithdrawnAt ? "withdrawn" : s.publishedAt ? "published" : "draft";
