import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("Hairvana kiosk salon session", async () => {
  const { readSalonToken, salonToken, pinHash } = await import("./kiosk");
  const biz = "11111111-1111-1111-1111-111111111111";
  it("signs a short session for one kiosk", () => {
    const t = salonToken(biz, "k1", 1_000_000);
    expect(readSalonToken(t, "k1", 1_000_000 + 60_000)).toBe(biz);
    expect(readSalonToken(t, "k2", 1_000_000)).toBeNull();
    expect(readSalonToken(t, "k1", 1_000_000 + 16 * 60_000)).toBeNull();
    expect(readSalonToken(t.replace(/.$/, (c) => (c === "a" ? "b" : "a")), "k1", 1_000_000)).toBeNull();
    expect(readSalonToken(`${biz}.k1.9999999999999.bad`, "k1")).toBeNull();
  });
  it("salts PINs by salon", () => {
    expect(pinHash(biz, "4821")).not.toBe(pinHash("22222222-2222-2222-2222-222222222222", "4821"));
  });
});
