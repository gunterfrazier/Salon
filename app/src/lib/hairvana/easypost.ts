import "server-only";

/** Shipping rates and labels through EasyPost (USPS, UPS, FedEx and more on one account). */
export const labelsReady = () => !!process.env.EASYPOST_API_KEY;

type Addr = { name?: string; line1: string; line2?: string; city: string; state: string; postal_code: string; phone?: string };
export interface Rate { id: string; carrier: string; service: string; cents: number; days: number | null }

async function ep<T>(path: string, body?: unknown): Promise<T> {
  const key = process.env.EASYPOST_API_KEY;
  if (!key) throw new Error("Shipping labels aren't set up.");
  const r = await fetch(`https://api.easypost.com/v2/${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Basic ${btoa(`${key}:`)}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined, cache: "no-store", signal: AbortSignal.timeout(20000),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((data as { error?: { message?: string } }).error?.message ?? `EasyPost request failed (${r.status}).`);
  return data as T;
}

const address = (a: Addr) => ({ name: a.name, street1: a.line1, street2: a.line2 || undefined, city: a.city, state: a.state, zip: a.postal_code, country: "US", phone: a.phone || undefined });

export async function getRates(from: Addr, to: Addr, ounces: number, reference: string): Promise<{ shipmentId: string; rates: Rate[] }> {
  const s = await ep<{ id: string; rates: { id: string; carrier: string; service: string; rate: string; delivery_days: number | null }[]; messages?: { message: string }[] }>("shipments", {
    shipment: { to_address: address(to), from_address: address(from), parcel: { weight: ounces }, reference, options: { label_format: "PDF", label_size: "4x6" } },
  });
  return { shipmentId: s.id, rates: s.rates.map((r) => ({ id: r.id, carrier: r.carrier, service: r.service, cents: Math.round(Number(r.rate) * 100), days: r.delivery_days })).sort((a, b) => a.cents - b.cents) };
}

export async function buyLabel(shipmentId: string, rateId: string): Promise<{ tracking: string; labelUrl: string; carrier: string; cents: number }> {
  const s = await ep<{ tracking_code: string; postage_label: { label_url: string }; selected_rate: { carrier: string; rate: string } }>(`shipments/${encodeURIComponent(shipmentId)}/buy`, { rate: { id: rateId } });
  return { tracking: s.tracking_code, labelUrl: s.postage_label.label_url, carrier: s.selected_rate.carrier, cents: Math.round(Number(s.selected_rate.rate) * 100) };
}
