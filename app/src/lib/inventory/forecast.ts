export type ForecastVisit = {
  id: string;
  clientId: string;
  staffId: string;
  start: string;
  chemicalServices: string[];
};

type Usage = { appointmentId: string; productId: string; containers: number };
type Stock = { id: string; onHand: number; reserved: number; minQty: number | null };

const keyFor = (visit: ForecastVisit) =>
  JSON.stringify([visit.clientId, visit.staffId, [...new Set(visit.chemicalServices)].sort()]);
const thousandths = (value: number) => Math.round(value * 1000);

/** Estimate from the latest comparable completed visit, using recorded container units. */
export function projectServiceStock(upcoming: ForecastVisit[], completed: ForecastVisit[], usage: Usage[], stock: Stock[]) {
  const latest = new Map<string, ForecastVisit>();
  for (const visit of completed) {
    const key = keyFor(visit);
    const prior = latest.get(key);
    if (!prior || visit.start > prior.start || (visit.start === prior.start && visit.id > prior.id)) latest.set(key, visit);
  }

  const usageByVisit = new Map<string, Usage[]>();
  for (const item of usage) {
    if (!Number.isFinite(item.containers) || item.containers <= 0) continue;
    const group = usageByVisit.get(item.appointmentId) ?? [];
    group.push(item);
    usageByVisit.set(item.appointmentId, group);
  }
  const inventory = new Map(stock.map((product) => [product.id, product]));
  const demand = new Map<string, { need: number; visits: Set<string>; firstShortage: string | null }>();
  const incomplete: ForecastVisit[] = [];
  const ordered = [...upcoming].sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));

  for (const visit of ordered) {
    const source = latest.get(keyFor(visit));
    const used = source ? usageByVisit.get(source.id) ?? [] : [];
    if (!used.length || used.some((item) => !inventory.has(item.productId))) incomplete.push(visit);

    for (const item of used) {
      const product = inventory.get(item.productId);
      if (!product) continue;
      const entry = demand.get(item.productId) ?? { need: 0, visits: new Set<string>(), firstShortage: null };
      entry.need += thousandths(item.containers);
      entry.visits.add(visit.id);
      if (thousandths(product.onHand) - thousandths(product.reserved) < entry.need) entry.firstShortage ??= visit.start;
      demand.set(item.productId, entry);
    }
  }

  const products = [...demand].map(([id, entry]) => {
    const product = inventory.get(id)!;
    const remaining = thousandths(product.onHand) - thousandths(product.reserved) - entry.need;
    return { ...product, demand: entry.need / 1000, visits: entry.visits.size, projected: remaining / 1000,
      firstShortage: entry.firstShortage, atReorder: product.minQty !== null && remaining <= thousandths(product.minQty) };
  });
  return { products: products.sort((a, b) => a.projected - b.projected), incomplete, covered: upcoming.length - incomplete.length };
}
