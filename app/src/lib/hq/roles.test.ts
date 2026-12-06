import { describe, expect, it } from "vitest";
import { cleanRoles, hasRole, hqHost, navFor } from "./roles";

describe("HQ roles", () => {
  it("lets owners do everything and Read only look without changing", () => {
    expect(hasRole(["owner"], ["warehouse"])).toBe(true);
    expect(hasRole(["support"], ["warehouse"])).toBe(false);
    expect(hasRole(["read_only"], ["support"], "view")).toBe(true);
    expect(hasRole(["read_only"], ["support"])).toBe(false);
    expect(hasRole([], "any")).toBe(false);
  });

  it("shows each employee only their sections", () => {
    expect(navFor(["driver"]).map((n) => n.label)).toEqual(["Home", "Delivery"]);
    expect(navFor(["support"]).map((n) => n.label)).toEqual(["Home", "Support", "Salons", "Announcements", "Help center", "Rollouts", "App feedback"]);
    expect(navFor(["owner"]).map((n) => n.label)).toContain("Employees");
  });

  it("cleans roles and recognizes the HQ address", () => {
    expect(cleanRoles(["support", "support", "boss", 3])).toEqual(["support"]);
    expect(hqHost("hq.chairvana.app")).toBe("hq");
    expect(hqHost("chairvana.app")).toBe("public");
    expect(hqHost("www.chairvana.app:443")).toBe("public");
    expect(hqHost("localhost:3100")).toBe("other");
  });
});
