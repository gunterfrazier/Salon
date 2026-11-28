import { describe, expect, it } from "vitest";
import { backgroundCss, cleanLook, onColor, THEMES, themeVars } from "./themes";

describe("screen themes", () => {
  it("ships five free themes, each with four accents and three backgrounds", () => {
    expect(THEMES.map((t) => t.key)).toEqual(["midnight", "linen", "blush", "barber", "sage"]);
    for (const t of THEMES) {
      expect(t.free).toBe(true);
      expect(t.accents).toHaveLength(4);
      expect(t.backgrounds.map((b) => b.key)).toContain("plain");
    }
  });

  it("maps screens saved before themes onto Midnight and Linen", () => {
    expect(cleanLook(null, "dark")).toMatchObject({ theme: "midnight", accent: "#b9dcf2", background: "plain" });
    expect(cleanLook(null, "light")).toMatchObject({ theme: "linen", accent: "#3f6a84" });
    expect(cleanLook(null, "brand")).toMatchObject({ theme: "midnight", accent: "brand", background: "glow" });
  });

  it("only allows the theme's own accents (or the salon's brand color) and backgrounds", () => {
    expect(cleanLook({ theme: "blush", accent: "#ff0000", background: "nope" })).toMatchObject({ accent: "#9a4a44", background: "plain" });
    expect(cleanLook({ theme: "blush", accent: "#7A4E6E" }).accent).toBe("#7a4e6e");
    expect(cleanLook({ theme: "sage", background: "media" }).background).toBe("plain"); // no picture picked
    expect(cleanLook({ theme: "sage", background: "media", mediaId: "11111111-1111-1111-1111-111111111111", dim: 200 })).toMatchObject({ background: "media", dim: 80 });
  });

  it("sets the theme's colors and font, with readable text on the accent", () => {
    const v = themeVars(cleanLook({ theme: "barber" }), null);
    expect(v["--background"]).toBe("#1c1d20");
    expect(v["--font-display"]).toContain("--font-oswald");
    expect(v["--on-accent"]).toBe("#0f0f11");
    expect(themeVars(cleanLook({ theme: "linen", accent: "brand" }), "#6b3a5b")["--accent"]).toBe("#6b3a5b");
    expect(onColor("#3f6a84")).toBe("#ffffff");
    expect(backgroundCss(cleanLook({ theme: "linen", background: "sand" }))).toContain("gradient");
  });
});
