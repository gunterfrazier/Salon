/**
 * What goes on each printed slip: receipts, gift cards and appointment cards.
 * The same data feeds the printable web pages and the receipt-printer bytes.
 */
import { Escpos, type PaperWidth } from "./escpos";

export interface SalonHeader {
  name: string;
  address: string | null;
  phone: string | null;
  web: string | null;
}

export interface ReceiptData {
  salon: SalonHeader;
  when: string;
  client: string | null;
  lines: { name: string; cents: number }[];
  subtotal: number;
  tip: number;
  deposit: number;
  refunded: number;
  paid: { method: string; cents: number }[];
  owed: number;
  footer: string | null;
}

export interface GiftCardData {
  salon: SalonHeader;
  code: string;
  amountCents: number;
  balanceCents: number;
  recipient: string | null;
  message: string | null;
  expires: string | null;
  checkUrl: string | null;
}

export interface AppointmentCardData {
  salon: SalonHeader;
  client: string | null;
  when: string;
  stylist: string | null;
  services: string[];
  manageUrl: string | null;
  note: string | null;
}

/** Receipts always show cents: $35.00. */
export const money = (cents: number) => `${cents < 0 ? "-" : ""}$${(Math.abs(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const showCode = (code: string) => code.replace(/(.{4})(?=.)/g, "$1-");

function header(p: Escpos, s: SalonHeader) {
  p.align("center").bold(true).size(2).line(s.name).size(1).bold(false);
  if (s.address) p.line(s.address);
  if (s.phone) p.line(s.phone);
  if (s.web) p.line(s.web);
  return p.align("left").rule();
}

export function receiptBytes(d: ReceiptData, width: PaperWidth, opts: { drawer?: boolean } = {}): Uint8Array {
  const p = header(new Escpos(width), d.salon);
  p.line(d.when);
  if (d.client) p.line(`Client: ${d.client}`);
  p.rule();
  for (const l of d.lines) p.pair(l.name, money(l.cents));
  p.rule().pair("Subtotal", money(d.subtotal));
  if (d.tip) p.pair("Tip", money(d.tip));
  p.bold(true).pair("Total", money(d.subtotal + d.tip)).bold(false);
  if (d.deposit) p.pair("Deposit paid earlier", `-${money(d.deposit)}`);
  for (const x of d.paid) p.pair(`Paid (${x.method})`, `-${money(x.cents)}`);
  if (d.refunded) p.pair("Refund issued", money(d.refunded));
  if (d.owed) p.bold(true).pair("Balance due", money(d.owed)).bold(false);
  p.rule().align("center");
  if (d.footer) p.lines(wrapLines(d.footer, width));
  p.line("Thank you!");
  if (opts.drawer) p.drawer();
  return p.cut().build();
}

export function giftCardBytes(d: GiftCardData, width: PaperWidth): Uint8Array {
  const p = new Escpos(width).align("center").line("GIFT CARD").bold(true).size(2).line(d.salon.name).size(1).bold(false).feed(1);
  if (d.recipient) p.line(`For ${d.recipient}`);
  p.size(2).bold(true).line(money(d.amountCents)).size(1).bold(false);
  if (d.message) p.feed(1).lines(wrapLines(`"${d.message}"`, width));
  p.feed(1).line("Code").size(2).bold(true).line(showCode(d.code)).size(1).bold(false);
  if (d.checkUrl) p.feed(1).qr(d.checkUrl, width === 58 ? 4 : 6);
  p.feed(1).lines(wrapLines(`Show this code when you pay. Not redeemable for cash.${d.expires ? ` Use by ${d.expires}.` : ""}`, width));
  if (d.salon.phone) p.line(d.salon.phone);
  return p.cut().build();
}

export function appointmentCardBytes(d: AppointmentCardData, width: PaperWidth): Uint8Array {
  const p = header(new Escpos(width), d.salon).align("center").line("YOUR NEXT VISIT").feed(1);
  if (d.client) p.line(d.client);
  p.bold(true).lines(wrapLines(d.when, width)).bold(false);
  if (d.stylist) p.line(`with ${d.stylist}`);
  if (d.services.length) p.lines(wrapLines(d.services.join(" + "), width));
  if (d.manageUrl) p.feed(1).qr(d.manageUrl, width === 58 ? 4 : 5).line("Scan to see or change it");
  if (d.note) p.feed(1).lines(wrapLines(d.note, width));
  return p.cut().build();
}

function wrapLines(text: string, width: PaperWidth): string[] {
  const cols = width === 58 ? 32 : 48;
  const out: string[] = [];
  for (const word of text.split(/\s+/)) {
    const last = out.at(-1);
    if (last !== undefined && last.length + word.length + 1 <= cols) out[out.length - 1] = `${last} ${word}`;
    else out.push(word.slice(0, cols));
  }
  return out;
}
