/** Legal entities: who owns the money for a location. Pure rules, no database. */

export const ENTITY_TYPES = {
  llc: "LLC",
  sole_proprietor: "Sole proprietor",
  corporation: "Corporation",
  partnership: "Partnership",
  other: "Other",
} as const;
export type EntityType = keyof typeof ENTITY_TYPES;

/** Pure input checks for a new or renamed entity. */
export function cleanEntity(input: { name: unknown; type: unknown; state: unknown }): { ok: true; value: { name: string; entity_type: EntityType; state: string | null } } | { ok: false; error: string } {
  const name = String(input.name ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  if (!name) return { ok: false, error: "Type the business's legal name, e.g. “Chairvana LLC”." };
  const type = String(input.type ?? "llc");
  if (!(type in ENTITY_TYPES)) return { ok: false, error: "Pick a business type." };
  const st = String(input.state ?? "").trim().toUpperCase();
  if (st && !/^[A-Z]{2}$/.test(st)) return { ok: false, error: "Use the two-letter state, e.g. AL." };
  return { ok: true, value: { name, entity_type: type as EntityType, state: st || null } };
}
