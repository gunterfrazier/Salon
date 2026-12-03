export type Merchandising = { headline: string; intro: string; featuredGroup: string; descriptions: Record<string, string> };

export function cleanMerchandising(raw: unknown): Merchandising {
  const value = (raw && typeof raw === "object" ? raw : {}) as Partial<Merchandising>;
  const trim = (input: unknown, max: number) => typeof input === "string" ? input.trim().slice(0, max) : "";
  const descriptions = Object.fromEntries(
    Object.entries(value.descriptions ?? {}).slice(0, 300).flatMap(([id, description]) => {
      const text = trim(description, 240);
      return /^[a-f0-9-]{36}$/i.test(id) && text ? [[id, text]] : [];
    }),
  );
  return { headline: trim(value.headline, 75), intro: trim(value.intro, 180), featuredGroup: trim(value.featuredGroup, 100), descriptions };
}
