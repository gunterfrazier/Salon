import { describe, expect, it } from "vitest";
import { cleanEntity } from "./rules";

describe("legal entity input", () => {
  it("cleans a valid entity", () => {
    expect(cleanEntity({ name: "  Chairvana   LLC ", type: "llc", state: "al" })).toEqual({ ok: true, value: { name: "Chairvana LLC", entity_type: "llc", state: "AL" } });
    expect(cleanEntity({ name: "Karissa Frazier", type: "sole_proprietor", state: "" })).toEqual({ ok: true, value: { name: "Karissa Frazier", entity_type: "sole_proprietor", state: null } });
  });
  it("rejects missing names, unknown types and bad states", () => {
    expect(cleanEntity({ name: " ", type: "llc", state: "" }).ok).toBe(false);
    expect(cleanEntity({ name: "X", type: "trust", state: "" }).ok).toBe(false);
    expect(cleanEntity({ name: "X", type: "llc", state: "Alabama" }).ok).toBe(false);
  });
});
