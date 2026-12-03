/**
 * Physical gift cards: turn what a magnetic stripe reader, a barcode scanner
 * or a person typed into one card number. Readers and scanners "type" into the
 * focused box and press Enter, so all three arrive the same way.
 *
 * A swiped credit or debit card is refused, so a payment card number is never
 * saved by mistake.
 */

export type CardInput = { ok: true; number: string; via: "swipe" | "typed" } | { ok: false; error: string };

/** Letters and digits only, upper case: "6012 3456-7890" → "601234567890". */
export const normalizeCardNumber = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");

const luhn = (digits: string) => {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
};

/** Looks like a Visa, Mastercard, Amex or Discover number (right length, issuer prefix and check digit). */
export function looksLikePaymentCard(n: string): boolean {
  if (!/^\d{13,19}$/.test(n) || !luhn(n)) return false;
  const p2 = Number(n.slice(0, 2));
  const p4 = Number(n.slice(0, 4));
  return n.startsWith("4") || (p2 >= 51 && p2 <= 55) || (p4 >= 2221 && p4 <= 2720) || p2 === 34 || p2 === 37 || n.startsWith("6011") || n.startsWith("65");
}

export function parseCardInput(raw: string): CardInput {
  const s = (raw ?? "").trim();
  if (!s) return { ok: false, error: "Scan, swipe or type the card number." };
  let number: string | null = null;
  let via: "swipe" | "typed" = "typed";
  let bankFormat = false;
  if (s.startsWith("%") || s.startsWith(";")) {
    via = "swipe";
    // Track 2: ;1234567890123456=YYMM…?   Track 1: %B1234…^NAME^…?  or a custom %DATA?
    const t2 = s.match(/;(\d{4,37})(?:=[^?]*)?\?/);
    const t1b = s.match(/%B(\d{4,19})\^/);
    const t1 = s.match(/^%([A-Za-z0-9 \-/]{4,76})\?/);
    if (t1b) {
      bankFormat = /\^[^^]*\^/.test(s);
      number = t1b[1];
    } else if (t2) number = t2[1];
    else if (t1) number = normalizeCardNumber(t1[1]);
    if (!number) return { ok: false, error: "That swipe didn't read. Swipe again, a little slower." };
  } else {
    number = normalizeCardNumber(s);
  }
  if (number.length < 4) return { ok: false, error: "That card number is too short." };
  if (number.length > 40) return { ok: false, error: "That card number is too long." };
  if (looksLikePaymentCard(number) && (via === "typed" || bankFormat || !number.startsWith("6"))) {
    return { ok: false, error: "That looks like a credit or debit card, not a gift card. Nothing was saved." };
  }
  return { ok: true, number, via };
}

/** "…7890": the last four, for lists and receipts. */
export const lastFour = (n: string) => `…${n.slice(-4)}`;

/** Card numbers for a range of printed cards: prefix + start…end, zero-padded to the same width. */
export function cardRange(prefix: string, from: string, to: string, max = 500): { ok: true; numbers: string[] } | { ok: false; error: string } {
  const p = normalizeCardNumber(prefix);
  if (!/^\d+$/.test(from) || !/^\d+$/.test(to)) return { ok: false, error: "Enter the first and last card numbers as digits." };
  const a = BigInt(from);
  const b = BigInt(to);
  const one = BigInt(1);
  if (b < a) return { ok: false, error: "The last number should be after the first." };
  if (b - a + one > BigInt(max)) return { ok: false, error: `Add up to ${max} cards at a time.` };
  const width = Math.max(from.length, to.length);
  const numbers: string[] = [];
  for (let i = a; i <= b; i += one) numbers.push(p + i.toString().padStart(width, "0"));
  const bad = numbers.find((n) => n.length < 4 || n.length > 40 || looksLikePaymentCard(n));
  if (bad) return { ok: false, error: `${bad} can't be a gift card number.` };
  return { ok: true, numbers };
}
