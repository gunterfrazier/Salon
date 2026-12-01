/**
 * Only what changed between two versions of a record, so audit rows stay small
 * and readable ("role: stylist → manager"). Values compare by JSON.
 */
export function changedFields(before: Record<string, unknown> | null | undefined, after: Record<string, unknown> | null | undefined): {
  before: Record<string, unknown>;
  after: Record<string, unknown>;
} {
  const b = before ?? {};
  const a = after ?? {};
  const keys = new Set([...Object.keys(b), ...Object.keys(a)]);
  const out = { before: {} as Record<string, unknown>, after: {} as Record<string, unknown> };
  for (const k of [...keys].sort()) {
    if (JSON.stringify(b[k] ?? null) === JSON.stringify(a[k] ?? null)) continue;
    out.before[k] = b[k] ?? null;
    out.after[k] = a[k] ?? null;
  }
  return out;
}

/** True when nothing differs. */
export const unchanged = (d: { before: Record<string, unknown>; after: Record<string, unknown> }) => Object.keys(d.after).length === 0;
