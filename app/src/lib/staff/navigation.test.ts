import { describe, expect, it } from "vitest";
import { navFor, permissionsFor } from "../auth/permissions";
import { pinnedStaffLinks, staffLinkGroups } from "./navigation";

describe("staff navigation", () => {
  it("pins the front desk workflow using only available links", () => {
    const links = navFor(permissionsFor("front_desk", null)).filter(({ href }) => href !== "/app/inbox");
    expect(pinnedStaffLinks(links, "front_desk").slice(0, 4).map(({ label }) => label))
      .toEqual(["Front desk", "Calendar", "Sell", "Today"]);
  });

  it("leaves every available tool in a single group", () => {
    const links = navFor(permissionsFor("owner", null));
    const all = staffLinkGroups(links).flatMap((group) => group.links.map(({ href }) => href));
    expect(all.sort()).toEqual(links.map(({ href }) => href).sort());
  });
});
