import { describe, expect, it } from "vitest";
import { cleanDisplayName, needsDisplayName, startingName } from "./names";

describe("display names", () => {
  it("cleans spacing, caps length and refuses email addresses", () => {
    expect(cleanDisplayName("  Karissa   Frazier ")).toBe("Karissa Frazier");
    expect(cleanDisplayName("k@x.com")).toBe("");
    expect(cleanDisplayName("a".repeat(100))).toHaveLength(60);
  });

  it("asks for a name when it's empty, an email, or the email's first part", () => {
    expect(needsDisplayName("", "k@x.com")).toBe(true);
    expect(needsDisplayName("karissafrazier22", "karissafrazier22@gmail.com")).toBe(true);
    expect(needsDisplayName("k@x.com", "k@x.com")).toBe(true);
    expect(needsDisplayName("Karissa", "karissafrazier22@gmail.com")).toBe(false);
  });

  it("starts from the name given at sign-up", () => {
    expect(startingName({ email: "g@x.com", user_metadata: { display_name: "Gunter" } })).toBe("Gunter");
    expect(startingName({ email: "gunter@x.com", user_metadata: {} })).toBe("gunter");
  });
});
