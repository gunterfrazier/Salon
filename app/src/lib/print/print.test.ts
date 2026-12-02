import { describe, expect, it } from "vitest";
import { appointmentCardBytes, giftCardBytes, receiptBytes, showCode, type ReceiptData } from "./documents";
import { ascii, columns, Escpos, twoCol, wrap } from "./escpos";

const text = (b: Uint8Array) => String.fromCharCode(...b);
const salon = { name: "Intensity Salon", address: "1 Main St, Ranburne AL", phone: "(256) 555-0100", web: "chairvana.app/s/intensity-salon" };

describe("ESC/POS encoder", () => {
  it("makes plain ASCII the printer can show", () => {
    expect(ascii("Café “crème” — 2 × $10 · ok…")).toBe('Cafe "creme" - 2 x $10 - ok...');
    expect(ascii("日本")).toBe("??");
  });
  it("lays out two columns and wraps to the paper", () => {
    expect(twoCol("Women's cut", "$35.00", 20)).toBe("Women's cut   $35.00");
    expect(twoCol("A very long service name here", "$35.00", 20)).toBe("A very lon... $35.00");
    expect(twoCol("A very long service name here", "$35.00", 20).length).toBe(20);
    expect(twoCol("A very long service name here", "$35.00", 20).endsWith(" $35.00")).toBe(true);
    expect(wrap("one two three four", 9)).toEqual(["one two", "three", "four"]);
    expect(columns(58)).toBe(32);
    expect(columns(80)).toBe(48);
  });
  it("starts with initialize and ends with a cut", () => {
    const b = new Escpos(80).line("Hi").cut().build();
    expect([...b.slice(0, 2)]).toEqual([0x1b, 0x40]);
    expect([...b.slice(-4)]).toEqual([0x1d, 0x56, 0x42, 0x00]);
    expect(text(b)).toContain("Hi\n");
  });
  it("encodes a QR code with its length", () => {
    const b = [...new Escpos(80).qr("ABC").build()];
    const store = b.findIndex((x, i) => x === 0x1d && b[i + 1] === 0x28 && b[i + 2] === 0x6b && b[i + 5] === 0x31 && b[i + 6] === 0x50);
    expect(b[store + 3]).toBe(6); // 3 bytes of data + 3
    expect(String.fromCharCode(...b.slice(store + 8, store + 11))).toBe("ABC");
  });
});

describe("printed documents", () => {
  const r: ReceiptData = {
    salon, when: "Dec 1, 2026, 3:30 PM", client: "Avery J.", lines: [{ name: "Women's cut", cents: 3500 }, { name: "Color Care Duo", cents: 4800 }],
    subtotal: 8300, tip: 1500, deposit: 2000, refunded: 0, paid: [{ method: "Cash", cents: 7800 }], owed: 0, footer: "Book your next visit at chairvana.app",
  };
  it("prints every line and total on a receipt", () => {
    const t = text(receiptBytes(r, 58));
    for (const s of ["Intensity Salon", "Client: Avery J.", "Women's cut", "$35.00", "Subtotal", "$83.00", "Tip", "$15.00", "Deposit paid earlier", "Total", "$98.00", "Paid (Cash)", "Thank you!"]) expect(t).toContain(s);
    expect(t.split("\n").every((l) => l.replace(/[\x00-\x1f]/g, "").length <= 32 + 8)).toBe(true);
  });
  it("opens the drawer only when asked", () => {
    const has = (b: Uint8Array) => text(b).includes(String.fromCharCode(0x1b, 0x70, 0));
    expect(has(receiptBytes(r, 80, { drawer: true }))).toBe(true);
    expect(has(receiptBytes(r, 80))).toBe(false);
  });
  it("prints gift and appointment cards", () => {
    const g = text(giftCardBytes({ salon, code: "ABCD2345", amountCents: 5000, balanceCents: 5000, recipient: "Sam", message: "Happy birthday", expires: null, checkUrl: null }, 80));
    expect(g).toContain("ABCD-2345");
    expect(g).toContain("$50.00");
    expect(g).toContain("For Sam");
    const a = text(appointmentCardBytes({ salon, client: "Avery", when: "Saturday, Dec 26 at 11:15 AM", stylist: "Maya", services: ["Gloss"], manageUrl: "https://chairvana.app/x", note: null }, 80));
    expect(a).toContain("YOUR NEXT VISIT");
    expect(a).toContain("with Maya");
    expect(showCode("ABCD2345EFGH")).toBe("ABCD-2345-EFGH");
  });
});
