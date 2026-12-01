import { describe, expect, it } from "vitest";
import { cleanStoryText, freeSlug, publishBlocker, storySlug, storyState } from "./rules";

describe("portfolio stories", () => {
  it("makes readable, unique web addresses", () => {
    expect(storySlug("Dimensional Brunette Gloss!")).toBe("dimensional-brunette-gloss");
    expect(storySlug("Café crème balayage")).toBe("cafe-creme-balayage");
    expect(storySlug("!!!")).toBe("look");
    expect(freeSlug("gloss", new Set(["gloss", "gloss-2"]))).toBe("gloss-3");
    expect(freeSlug("gloss", new Set())).toBe("gloss");
  });
  it("cleans text and needs a title", () => {
    expect(cleanStoryText({ title: "  Soft   wave \n bob ", goal: "a\n\n\n\nb" })).toEqual({ ok: true, value: { title: "Soft wave bob", subtitle: null, goal: "a\n\nb", approach: null, aftercare: null } });
    expect(cleanStoryText({ title: " " }).ok).toBe(false);
  });
  it("publishes only with an after photo and the client's OK", () => {
    const ok = { afterPath: "a.jpg", consentAt: "2026-12-01T00:00:00Z", consentWithdrawnAt: null };
    expect(publishBlocker(ok)).toBeNull();
    expect(publishBlocker({ ...ok, afterPath: null })).toMatch(/after photo/);
    expect(publishBlocker({ ...ok, consentAt: null })).toMatch(/client's OK/);
    expect(publishBlocker({ ...ok, consentWithdrawnAt: "2026-12-02T00:00:00Z" })).toMatch(/withdrew/);
    expect(storyState({ publishedAt: null, consentWithdrawnAt: null })).toBe("draft");
    expect(storyState({ publishedAt: "x", consentWithdrawnAt: null })).toBe("published");
    expect(storyState({ publishedAt: null, consentWithdrawnAt: "x" })).toBe("withdrawn");
  });
});
