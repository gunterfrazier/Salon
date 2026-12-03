import { describe, expect, it } from "vitest";
import { cardRange, lastFour, looksLikePaymentCard, parseCardInput } from "./card-input";

describe("physical gift card input", () => {
  it("reads a barcode or typed number", () => {
    expect(parseCardInput("  6035 7100-0012 3456 ")).toEqual({ ok: true, number: "6035710000123456", via: "typed" });
    expect(parseCardInput("ints-0042")).toEqual({ ok: true, number: "INTS0042", via: "typed" });
  });

  it("reads magnetic stripe tracks", () => {
    expect(parseCardInput(";6035710000123456=4912?")).toMatchObject({ ok: true, number: "6035710000123456", via: "swipe" });
    expect(parseCardInput("%INTENSITY0042?;0042=?")).toMatchObject({ ok: true, number: "0042" });
    expect(parseCardInput("%INTENSITY0042?")).toMatchObject({ ok: true, number: "INTENSITY0042" });
    expect(parseCardInput("%E?")).toMatchObject({ ok: false });
  });

  it("refuses credit and debit cards", () => {
    expect(looksLikePaymentCard("4111111111111111")).toBe(true);
    expect(looksLikePaymentCard("5555555555554444")).toBe(true);
    expect(looksLikePaymentCard("378282246310005")).toBe(true);
    expect(parseCardInput("4111 1111 1111 1111")).toMatchObject({ ok: false });
    expect(parseCardInput("%B4111111111111111^DOE/JANE^2512101?;4111111111111111=2512101?")).toMatchObject({ ok: false });
    expect(parseCardInput(";5555555555554444=2512?")).toMatchObject({ ok: false });
  });

  it("allows store-card ranges on a swipe and odd lengths", () => {
    expect(parseCardInput(";6011000990139424=4912?")).toMatchObject({ ok: true });
    expect(parseCardInput("12")).toMatchObject({ ok: false });
  });

  it("makes ranges of printed card numbers", () => {
    expect(cardRange("INT", "0098", "0101")).toEqual({ ok: true, numbers: ["INT0098", "INT0099", "INT0100", "INT0101"] });
    expect(cardRange("", "5", "4")).toMatchObject({ ok: false });
    expect(cardRange("", "1", "1000")).toMatchObject({ ok: false });
    expect(lastFour("6035710000123456")).toBe("…3456");
  });
});
