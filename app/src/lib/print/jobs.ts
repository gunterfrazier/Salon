/** Print jobs: what each kind needs, and the page that prints it. Pure. */

export type JobKind = "receipt" | "gift_card" | "appointment_card" | "labels";
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const LABEL_FORMATS = ["shelf", "sheet30", "thermal", "placard", "tent", "hanging"] as const;
export type LabelFormat = (typeof LABEL_FORMATS)[number];

export type JobPayload =
  | { kind: "receipt"; appointment?: string; sale?: string }
  | { kind: "gift_card"; card: string }
  | { kind: "appointment_card"; appointment: string }
  | { kind: "labels"; ids: string[]; format: LabelFormat; showPrice: boolean };

/** A payload from the browser, checked; null when it isn't one. */
export function cleanPayload(kind: string, raw: unknown): JobPayload | null {
  const r = (raw ?? {}) as Record<string, unknown>;
  const id = (v: unknown) => (typeof v === "string" && UUID.test(v) ? v : undefined);
  if (kind === "receipt") {
    const appointment = id(r.appointment), sale = id(r.sale);
    return appointment || sale ? { kind, ...(appointment ? { appointment } : { sale }) } : null;
  }
  if (kind === "gift_card") return id(r.card) ? { kind, card: id(r.card)! } : null;
  if (kind === "appointment_card") return id(r.appointment) ? { kind, appointment: id(r.appointment)! } : null;
  if (kind === "labels") {
    const ids = Array.isArray(r.ids) ? r.ids.map(id).filter((x): x is string => !!x) : [];
    const format = LABEL_FORMATS.includes(r.format as LabelFormat) ? (r.format as LabelFormat) : null;
    if (!ids.length || ids.length > 300 || !format) return null;
    return { kind, ids: [...new Set(ids)], format, showPrice: r.showPrice !== false };
  }
  return null;
}

/** The page that prints a job with the browser's print dialog. */
export function pageFor(p: JobPayload): string {
  switch (p.kind) {
    case "receipt": return p.appointment ? `/app/receipt?appointment=${p.appointment}` : `/app/receipt?sale=${p.sale}`;
    case "gift_card": return `/app/sell/gift-cards/${p.card}`;
    case "appointment_card": return `/app/print/appointment-card?appointment=${p.appointment}`;
    case "labels": return `/app/inventory/labels/print?format=${p.format}&price=${p.showPrice ? 1 : 0}&ids=${p.ids.join(",")}`;
  }
}

/** Slips a receipt printer can print itself (labels need a page). */
export const slipKind = (k: JobKind) => k !== "labels";

/** A station counts as online if it checked in during the last two minutes. */
export const ONLINE_MS = 2 * 60_000;
