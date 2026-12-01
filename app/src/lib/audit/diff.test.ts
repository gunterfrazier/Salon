import { describe, expect, it } from "vitest";
import { changedFields, unchanged } from "./diff";

describe("audit diff", () => {
  it("keeps only changed fields, in key order", () => {
    expect(changedFields({ role: "stylist", name: "Ana", phone: null }, { role: "manager", name: "Ana", phone: "205" })).toEqual({
      before: { phone: null, role: "stylist" },
      after: { phone: "205", role: "manager" },
    });
  });
  it("compares nested values by content", () => {
    expect(unchanged(changedFields({ perms: { a: true } }, { perms: { a: true } }))).toBe(true);
    expect(changedFields({ perms: { a: true } }, { perms: { a: false } }).after).toEqual({ perms: { a: false } });
  });
  it("treats missing and null alike, and handles new records", () => {
    expect(unchanged(changedFields({ note: null }, {}))).toBe(true);
    expect(changedFields(null, { role: "owner" })).toEqual({ before: { role: null }, after: { role: "owner" } });
  });
});
