/** A salon's external shop links (its own merch site). Pure cleaning. */

export interface ExternalLink {
  key: string;
  label: string;
  url: string;
}

export const MAX_LINKS = 3;

export function cleanLinks(raw: unknown): ExternalLink[] {
  if (!Array.isArray(raw)) return [];
  const out: ExternalLink[] = [];
  for (const r of raw) {
    const label = String((r as ExternalLink)?.label ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
    let url: URL | null = null;
    try { url = new URL(String((r as ExternalLink)?.url ?? "").trim()); } catch { url = null; }
    if (!label || !url || url.protocol !== "https:" || !url.hostname.includes(".")) continue;
    const key = String((r as ExternalLink)?.key ?? "").replace(/[^a-z0-9-]/g, "").slice(0, 40) || `link-${out.length + 1}`;
    if (out.some((o) => o.key === key)) continue;
    out.push({ key, label, url: url.toString() });
    if (out.length === MAX_LINKS) break;
  }
  return out;
}
