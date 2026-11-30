import { describe, expect, it } from "vitest";
import { cleanPlaylist, cleanSettings, cleanStage, fromTemplate, liveSlides, SLIDES, stageNeeds, TEMPLATES } from "./slides";

describe("screen playlists", () => {
  it("templates only use slides their audience may see", () => {
    for (const t of TEMPLATES) {
      if (t.audience === "public") for (const s of t.slides) expect(SLIDES[s].audience, `${t.key}: ${s}`).toBe("public");
      expect(cleanPlaylist(fromTemplate(t), t.audience)).toHaveLength(t.slides.length);
    }
  });

  it("never keeps staff slides on a public screen", () => {
    const raw = [{ type: "today", seconds: 30 }, { type: "hours", seconds: 20 }, { type: "clientcard" }];
    expect(cleanPlaylist(raw, "public").map((s) => s.type)).toEqual(["hours"]);
    expect(cleanPlaylist(raw, "staff").map((s) => s.type)).toEqual(["today", "hours", "clientcard"]);
  });

  it("keeps custom Specials text and framing without changing legacy defaults", () => {
    const bgMediaId = "00000000-0000-0000-0000-000000000001";
    const [custom, legacy] = cleanPlaylist([
      { type: "specials", title: "Winter Color", body: "Book today", bgMediaId, photoFit: "contain" },
      { type: "specials", photoFit: "stretch" },
    ], "public");
    expect(custom).toMatchObject({ title: "Winter Color", body: "Book today", bgMediaId, photoFit: "contain" });
    expect(legacy.photoFit).toBeUndefined();
    expect(legacy.title).toBeUndefined();
  });

  it("cleans times, text and references", () => {
    const [m, i] = cleanPlaylist(
      [
        { type: "message", seconds: 1, title: "  Holiday hours  ", body: "x".repeat(900), until: "2026-12-26", staffId: "nope" },
        { type: "image", mediaId: "00000000-0000-0000-0000-000000000001", seconds: 9999 },
        { type: "image" },
        { type: "message" },
        { type: "bogus" },
        "junk",
      ],
      "public",
    );
    expect(m).toMatchObject({ type: "message", seconds: 5, title: "Holiday hours", until: "2026-12-26" });
    expect(m.body).toHaveLength(400);
    expect(m.staffId).toBeUndefined();
    expect(i).toMatchObject({ type: "image", seconds: 600 });
    expect(cleanPlaylist("nope", "public")).toEqual([]);
  });

  it("keeps video and background pictures only where they make sense", () => {
    const id = "00000000-0000-0000-0000-000000000009";
    const p = cleanPlaylist([{ type: "video" }, { type: "video", mediaId: id }, { type: "specials", bgMediaId: id }, { type: "image", mediaId: id, bgMediaId: id }], "public");
    expect(p.map((s) => s.type)).toEqual(["video", "specials", "image"]);
    expect(p[1].bgMediaId).toBe(id);
    expect(p[2].bgMediaId).toBeUndefined();
  });

  it("drops slides whose end date has passed", () => {
    const p = cleanPlaylist([{ type: "message", title: "Closed Thanksgiving", until: "2026-11-26" }, { type: "hours" }], "public");
    expect(liveSlides(p, "2026-11-27").map((s) => s.type)).toEqual(["hours"]);
    expect(liveSlides(p, "2026-11-26")).toHaveLength(2);
  });

  it("reads settings", () => {
    expect(cleanSettings({ touch: true })).toMatchObject({ touch: true, header: true, theme: "dark", rotate: 0, look: { theme: "midnight" } });
    expect(cleanSettings(null)).toEqual({ touch: false, header: true, theme: "dark", rotate: 0, look: { theme: "midnight", accent: "#b9dcf2", background: "plain", dim: 55 }, stage: { layout: "full", side: "walkins", ticker: [], tickerSpecials: true, transition: "fade", motion: true } });
    expect(cleanSettings({ theme: "brand", rotate: 90 })).toMatchObject({ theme: "brand", rotate: 90 });
    expect(cleanSettings({ theme: "neon", rotate: 45 })).toMatchObject({ theme: "dark", rotate: 0 });
  });
});

describe("layout and motion", () => {
  it("cleans the stage and says what extra data it needs", () => {
    const st = cleanStage({ layout: "side-ticker", side: "openings", ticker: ["  Closed  Dec 25 ", "", 5], transition: "spin", motion: false });
    expect(st).toEqual({ layout: "side-ticker", side: "openings", ticker: ["Closed Dec 25"], tickerSpecials: true, transition: "fade", motion: false });
    expect(stageNeeds(st)).toEqual(["openings", "specials"]);
    expect(stageNeeds(cleanStage({ layout: "full" }))).toEqual([]);
    expect(stageNeeds(cleanStage({ layout: "ticker", tickerSpecials: false }))).toEqual([]);
  });
});
