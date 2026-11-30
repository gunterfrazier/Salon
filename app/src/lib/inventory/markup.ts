export const matchFields = ["vendor", "brand", "line", "tag"] as const;
export type MarkupRule = { field: (typeof matchFields)[number]; match: string; priority: number; markup: number };
export type Markup = { defaultMarkup: number | null; rules: MarkupRule[] };
export type PriceInputs = { costCents: number | null; override: number | null; vendor: string | null; brand: string; line: string | null; tags: string[] };
export type Suggestion = { price: number | null; reason: string; conflict: boolean };
const normalize = (value: string | null) => value?.trim().toLowerCase() ?? "";
const percent = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1000;
export const emptyMarkup: Markup = { defaultMarkup: null, rules: [] };

export function cleanMarkup(raw: unknown): Markup | null {
  if (!raw || typeof raw !== "object") return null;
  const { defaultMarkup, rules } = raw as Markup;
  if (!(defaultMarkup === null || percent(defaultMarkup)) || !Array.isArray(rules) || rules.length > 60) return null;
  if (!rules.every((rule) => rule && matchFields.includes(rule.field) && typeof rule.match === "string" && rule.match.trim() && rule.match.length <= 80 &&
    Number.isInteger(rule.priority) && rule.priority >= 0 && rule.priority <= 100 && percent(rule.markup))) return null;
  return { defaultMarkup, rules: rules.map(({ field, match, priority, markup }) => ({ field, match: match.trim(), priority, markup })) };
}

export function suggestPrice(product: PriceInputs, config: Markup): Suggestion {
  if (product.override !== null) return { price: product.override, reason: "Manual override", conflict: false };
  if (product.costCents === null) return { price: null, reason: "Set a unit cost", conflict: false };
  const rules = config.rules.filter((rule) => {
    const match = normalize(rule.match);
    return rule.field === "tag" ? product.tags.some((tag) => normalize(tag) === match) : normalize(product[rule.field]) === match;
  }).sort((a, b) => a.priority - b.priority);
  const winner = rules[0];
  if (winner && rules.some((rule) => rule.priority === winner.priority && rule.markup !== winner.markup)) {
    return { price: null, reason: `Conflicting rules at priority ${winner.priority}`, conflict: true };
  }
  const rate = winner?.markup ?? config.defaultMarkup;
  if (rate === null) return { price: null, reason: "No matching rule", conflict: false };
  const reason = winner ? `${winner.field === "vendor" ? "Supplier" : winner.field} · ${winner.match}` : "Salon default";
  const price = Math.round(product.costCents * (1 + rate / 100));
  return price > 1_000_000 ? { price: null, reason: "Suggested price exceeds the sales limit", conflict: false } : { price, reason, conflict: false };
}
