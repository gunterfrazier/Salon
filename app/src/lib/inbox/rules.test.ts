import { describe, expect, it } from "vitest";
import { cleanBody, contactKey, isUnread, pickCandidate, showContact } from "./rules";

describe("inbox rules", () => {
  it("keys contacts", () => {
    expect(contactKey("sms", "+1 (256) 555-0100")).toBe("2565550100");
    expect(contactKey("sms", "555-0100")).toBeNull();
    expect(contactKey("email", " Ana@Example.COM ")).toBe("ana@example.com");
    expect(contactKey("email", "nope")).toBeNull();
    expect(showContact("sms", "2565550100")).toBe("(256) 555-0100");
  });

  it("routes a text to the salon that last wrote, then last visited, then newest", () => {
    const base = { clientId: "c", lastOutboundAt: null, lastVisitAt: null, clientCreatedAt: "2026-01-01T00:00:00Z" };
    expect(pickCandidate([])).toBeNull();
    expect(pickCandidate([
      { ...base, businessId: "a", lastVisitAt: "2026-11-30T00:00:00Z" },
      { ...base, businessId: "b", lastOutboundAt: "2026-11-01T00:00:00Z" },
    ])!.businessId).toBe("b");
    expect(pickCandidate([
      { ...base, businessId: "a", lastVisitAt: "2026-10-30T00:00:00Z" },
      { ...base, businessId: "b", lastVisitAt: "2026-11-30T00:00:00Z" },
    ])!.businessId).toBe("b");
    expect(pickCandidate([
      { ...base, businessId: "a", clientCreatedAt: "2026-05-01T00:00:00Z" },
      { ...base, businessId: "b" },
    ])!.businessId).toBe("a");
  });

  it("knows what's unread", () => {
    expect(isUnread(null, null)).toBe(false);
    expect(isUnread("2026-12-01T10:00:00Z", null)).toBe(true);
    expect(isUnread("2026-12-01T10:00:00Z", "2026-12-01T10:05:00Z")).toBe(false);
    expect(isUnread("2026-12-01T10:06:00Z", "2026-12-01T10:05:00Z")).toBe(true);
  });

  it("cleans message text", () => {
    expect(cleanBody("  Hi!\r\n\r\n\r\n\r\nSee you  \n ")).toBe("Hi!\n\nSee you");
    expect(cleanBody("   ")).toBeNull();
    expect(cleanBody("x".repeat(2000))!.length).toBe(1600);
  });
});
