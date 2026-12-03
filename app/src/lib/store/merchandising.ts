import { isDateStr } from "../time/zone";

export type RetailOffer = { group: string; percent: number; startsOn: string; endsOn: string };
export type Merchandising = { headline: string; intro: string; featuredGroup: string; descriptions: Record<string, string>; retailOffer: RetailOffer | null };

function validDate(value: unknown): value is string {
  if (!isDateStr(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}

export function cleanMerchandising(raw: unknown): Merchandising {
  const value = (raw && typeof raw === "object" ? raw : {}) as Partial<Merchandising>;
  const trim = (input: unknown, max: number) => typeof input === "string" ? input.trim().slice(0, max) : "";
  const descriptions = Object.fromEntries(
    Object.entries(value.descriptions ?? {}).slice(0, 300).flatMap(([id, description]) => {
      const text = trim(description, 240);
      return /^[a-f0-9-]{36}$/i.test(id) && text ? [[id, text]] : [];
    }),
  );
  const offer = value.retailOffer;
  const group = trim(offer?.group, 100);
  const retailOffer = offer && group && Number.isInteger(offer.percent) && offer.percent >= 1 && offer.percent <= 90
    && validDate(offer.startsOn) && validDate(offer.endsOn) && offer.startsOn <= offer.endsOn
    ? { group, percent: offer.percent, startsOn: offer.startsOn, endsOn: offer.endsOn }
    : null;
  return { retailOffer, headline: trim(value.headline, 75), intro: trim(value.intro, 180), featuredGroup: trim(value.featuredGroup, 100), descriptions };
}
