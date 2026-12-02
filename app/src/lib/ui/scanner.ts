/**
 * Wired and Bluetooth barcode scanners act like a keyboard: they "type" the
 * code very quickly and press Enter. This tells a scan from a person typing by
 * speed alone: at least 4 characters, each within a few milliseconds of the last.
 */

export const MIN_LENGTH = 4;
/** Scanners send a character every few ms; people take 80 ms or more. */
export const MAX_GAP_MS = 50;

export class ScanDetector {
  private buf = "";
  private last = 0;

  /** Feed one key; returns the scanned code when a fast burst ends with Enter or Tab. */
  key(key: string, at: number): string | null {
    const gap = this.last ? at - this.last : 0;
    this.last = at;
    if (key === "Enter" || key === "Tab") {
      const code = this.buf;
      const ok = code.length >= MIN_LENGTH && gap <= MAX_GAP_MS;
      this.reset();
      return ok ? code : null;
    }
    if (key.length !== 1) return null; // Shift and the like
    if (this.buf && gap > MAX_GAP_MS) {
      // A pause: start over from this key.
      this.buf = "";
    }
    this.buf += key;
    if (this.buf.length > 64) this.reset();
    return null;
  }

  /** True while a fast burst is under way (so the page can keep keys out of other fields). */
  busy(at: number): boolean {
    return this.buf.length >= 2 && at - this.last <= MAX_GAP_MS;
  }

  reset() {
    this.buf = "";
    this.last = 0;
  }
}

export type ScannerMode = "camera" | "hardware";
export const SCANNER_KEY = "cv_scanner";
