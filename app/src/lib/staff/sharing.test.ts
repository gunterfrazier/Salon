import { describe, expect, it } from "vitest";
import { applies, canBookFor, canSee, cleanPolicyScope, cleanSharing, kindOf, sharingFor, type Viewer } from "./sharing";

const desk: Viewer = { staffId: "d", role: "front_desk", all: true };
const owner: Viewer = { staffId: "o", role: "owner", all: true };
const stylistAll: Viewer = { staffId: "s", role: "stylist", all: true };
const stylistOwn: Viewer = { staffId: "s", role: "stylist", all: false };

describe("booth renter sharing", () => {
  it("defaults to the salon's usual rules", () => {
    expect(cleanSharing(null)).toEqual({ see: "team", book: "team", online: true });
  });

  it("never lets booking reach further than seeing", () => {
    expect(cleanSharing({ see: "me", book: "team" }).book).toBe("me");
    expect(cleanSharing({ see: "desk", book: "team" }).book).toBe("desk");
  });

  it("only booth renters can narrow their calendar", () => {
    expect(kindOf({ role: "renter" })).toBe("booth");
    expect(kindOf({ role: "stylist", pay_type: "booth_rent" })).toBe("booth");
    expect(kindOf({ role: "stylist", pay_type: "commission" })).toBe("commission");
    expect(sharingFor({ role: "stylist", calendar_sharing: { see: "me" } }).see).toBe("team");
    expect(sharingFor({ role: "renter", calendar_sharing: { see: "me" } }).see).toBe("me");
  });

  it("desk level: front desk, managers and owners, not other stylists", () => {
    const r = { id: "r", sharing: cleanSharing({ see: "desk", book: "desk" }) };
    expect(canSee(desk, r)).toBe(true);
    expect(canSee(owner, r)).toBe(true);
    expect(canSee(stylistAll, r)).toBe(false);
    expect(canBookFor(desk, r)).toBe(true);
  });

  it("me level: only the renter", () => {
    const r = { id: "r", sharing: cleanSharing({ see: "me" }) };
    expect(canSee(owner, r)).toBe(false);
    expect(canSee({ staffId: "r", role: "renter", all: false }, r)).toBe(true);
  });

  it("without everyone's calendar, only your own", () => {
    expect(canSee(stylistOwn, { id: "x", sharing: cleanSharing({}) })).toBe(false);
    expect(canSee(stylistAll, { id: "x", sharing: cleanSharing({}) })).toBe(true);
  });
});

describe("policy scope", () => {
  it("cleans and applies by stylist kind", () => {
    const s = cleanPolicyScope({ sick: "commission", ownPrices: "nope" });
    expect(s).toEqual({ sick: "commission", ownPrices: "both" });
    expect(applies(s.sick, "booth")).toBe(false);
    expect(applies(s.sick, "commission")).toBe(true);
    expect(applies("both", "booth")).toBe(true);
  });
});
