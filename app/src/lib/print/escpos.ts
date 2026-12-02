/**
 * ESC/POS: the command language most receipt printers speak (Epson, Star in
 * ESC/POS mode, Munbyn, Rongta, and most Bluetooth and USB thermal printers).
 * Builds the bytes to send; nothing here talks to a printer.
 */

/** Characters per line in the printer's normal font. */
export type PaperWidth = 58 | 80;
export const columns = (w: PaperWidth) => (w === 58 ? 32 : 48);

const ESC = 0x1b;
const GS = 0x1d;

/** Printers use a single-byte code page; turn text into plain ASCII. */
export function ascii(text: string): string {
  return text
    .normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/…/g, "...").replace(/×/g, "x").replace(/·/g, "-").replace(/•/g, "*")
    .replace(/[^\x20-\x7e\n]/g, "?");
}

/** Left text and right text on one line, the left cut short if needed. */
export function twoCol(left: string, right: string, width: number): string {
  const r = ascii(right);
  const room = Math.max(1, width - r.length - 1);
  let l = ascii(left);
  if (l.length > room) l = room > 3 ? `${l.slice(0, room - 3)}...` : l.slice(0, room);
  return l + " ".repeat(width - l.length - r.length) + r;
}

/** Word-wrap text to the line width. */
export function wrap(text: string, width: number): string[] {
  const out: string[] = [];
  for (const para of ascii(text).split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      if (word.length > width) {
        if (line) { out.push(line); line = ""; }
        for (let i = 0; i < word.length; i += width) out.push(word.slice(i, i + width));
        continue;
      }
      if (!line) line = word;
      else if (line.length + 1 + word.length <= width) line += ` ${word}`;
      else { out.push(line); line = word; }
    }
    out.push(line);
  }
  return out;
}

export class Escpos {
  private bytes: number[] = [];
  constructor(readonly width: PaperWidth) {
    this.raw(ESC, 0x40); // initialize
  }
  private raw(...b: number[]) { this.bytes.push(...b); return this; }
  text(s: string) { for (const ch of ascii(s)) this.bytes.push(ch.charCodeAt(0)); return this; }
  line(s = "") { return this.text(s).raw(0x0a); }
  lines(list: string[]) { for (const l of list) this.line(l); return this; }
  align(a: "left" | "center" | "right") { return this.raw(ESC, 0x61, a === "left" ? 0 : a === "center" ? 1 : 2); }
  bold(on: boolean) { return this.raw(ESC, 0x45, on ? 1 : 0); }
  /** 1 = normal, 2 = double width and height. */
  size(n: 1 | 2) { return this.raw(GS, 0x21, n === 2 ? 0x11 : 0x00); }
  rule(ch = "-") { return this.line(ch.repeat(columns(this.width))); }
  pair(left: string, right: string) { return this.line(twoCol(left, right, columns(this.width))); }
  feed(n = 1) { return this.raw(ESC, 0x64, Math.max(0, Math.min(n, 10))); }
  /** A QR code with the printer's own QR support (GS ( k). */
  qr(data: string, moduleSize = 6) {
    const d = [...ascii(data)].map((c) => c.charCodeAt(0));
    const len = d.length + 3;
    return this
      .raw(GS, 0x28, 0x6b, 4, 0, 0x31, 0x41, 0x32, 0x00) // model 2
      .raw(GS, 0x28, 0x6b, 3, 0, 0x31, 0x43, Math.max(1, Math.min(moduleSize, 16))) // size
      .raw(GS, 0x28, 0x6b, 3, 0, 0x31, 0x45, 0x31) // error correction M
      .raw(GS, 0x28, 0x6b, len & 0xff, len >> 8, 0x31, 0x50, 0x30, ...d) // store
      .raw(GS, 0x28, 0x6b, 3, 0, 0x31, 0x51, 0x30); // print
  }
  /** Open a cash drawer wired to the printer (pin 2). */
  drawer() { return this.raw(ESC, 0x70, 0, 25, 250); }
  /** Feed past the cutter and cut (printers without a cutter ignore it). */
  cut() { return this.feed(4).raw(GS, 0x56, 0x42, 0x00); }
  build(): Uint8Array { return Uint8Array.from(this.bytes); }
}
