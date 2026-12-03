import { describe, expect, it } from "vitest";
import { luxeCollection, LUXE_ARTWORK, LUXE_COLLECTIONS } from "./hollywood-luxe";

describe("Hollywood Luxe collection navigation", () => {
  it("maps existing catalog groups without changing their stored values", () => {
    for (const group of ["Shampoo", "Conditioner", "Treatment"]) expect(luxeCollection(group)?.id).toBe("haircare");
    for (const group of ["Styling", "Tools"]) expect(luxeCollection(group)?.id).toBe("styling");
    expect(luxeCollection("Merchandise")?.id).toBe("apparel");
    expect(luxeCollection(" Gift Sets ")?.id).toBe("gifts");
    expect(luxeCollection(null)).toBeUndefined();
    expect(luxeCollection("Other")).toBeUndefined();
  });
  it("provides distinct local artwork for each collection and viewport", () => {
    expect(new Set(Object.values(LUXE_ARTWORK)).size).toBe(6);
    expect(LUXE_COLLECTIONS.map(c => c.id)).toEqual(["haircare", "styling", "apparel", "gifts"]);
  });
});
