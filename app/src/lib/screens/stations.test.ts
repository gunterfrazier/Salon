import { describe, expect, it } from "vitest";
import { cleanPlaylist } from "./slides";
import { stationName, stationPlaylist, takesClients } from "./stations";

describe("stylist stations", () => {
  it("names a station after the first name", () => {
    expect(stationName("Karissa Frazier")).toBe("Karissa's station");
    expect(stationName("Jess")).toBe("Jess' station");
    expect(stationName("  ")).toBe("Stylist's station");
  });

  it("shows only that stylist's day and week, and survives cleaning", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const p = stationPlaylist(id);
    expect(p.map((s) => [s.type, s.staffId])).toEqual([["today", id], ["week", id]]);
    expect(cleanPlaylist(p, "staff")).toEqual(p);
  });

  it("gives stations to active team members who take clients", () => {
    const base = { id: "x", display_name: "A", active: true, bookable: true, suspended_at: null };
    expect(takesClients(base)).toBe(true);
    expect(takesClients({ ...base, bookable: false })).toBe(false);
    expect(takesClients({ ...base, active: false })).toBe(false);
    expect(takesClients({ ...base, suspended_at: "2026-12-01" })).toBe(false);
  });
});
