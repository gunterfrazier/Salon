import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { orderStops } from "./delivery";

export interface RunStop {
  id: string; fixed: number; lat: number | null; lng: number | null;
  orderId: string; number: number; status: string; deliveryOn: string | null; late: boolean;
  salon: string; phone: string | null; address: Record<string, string> | null; note: string; boxes: number; deliveredTo: string;
}

/**
 * One route's run for a day: orders set for that day (or earlier and still
 * not delivered), plus ones already delivered that day, in stop order.
 */
export async function loadRun(db: SupabaseClient, routeId: string, day: string): Promise<RunStop[]> {
  const { data: accts } = await db.from("hv_accounts").select("business_id,route_stop").eq("route_id", routeId);
  const ids = (accts ?? []).map((a) => a.business_id as string);
  if (!ids.length) return [];
  const stopNo = new Map((accts ?? []).map((a) => [a.business_id as string, a.route_stop as number]));
  const [{ data: open }, { data: done }, { data: s }] = await Promise.all([
    db.from("hv_orders").select("id,number,status,delivery_on,ship_to,salon_note,delivered_to,business_id,businesses(name,phone,lat,lng),hv_order_lines(qty)").eq("fulfillment", "delivery").in("business_id", ids).in("status", ["placed", "processing", "shipped"]).lte("delivery_on", day),
    db.from("hv_orders").select("id,number,status,delivery_on,ship_to,salon_note,delivered_to,business_id,businesses(name,phone,lat,lng),hv_order_lines(qty)").eq("fulfillment", "delivery").in("business_id", ids).eq("status", "delivered").gte("delivered_at", `${day}T00:00:00`).lte("delivered_at", `${day}T23:59:59.999`),
    db.from("hv_settings").select("ship_from").maybeSingle(),
  ]);
  type O = { id: string; number: number; status: string; delivery_on: string | null; ship_to: Record<string, string> | null; salon_note: string; delivered_to: string; business_id: string; businesses: { name: string; phone: string | null; lat: number | null; lng: number | null } | null; hv_order_lines: { qty: number }[] };
  const stops: RunStop[] = ([...(open ?? []), ...(done ?? [])] as unknown as O[]).map((o) => ({
    id: o.id, orderId: o.id, number: o.number, status: o.status, deliveryOn: o.delivery_on, late: !!o.delivery_on && o.delivery_on < day && o.status !== "delivered",
    fixed: stopNo.get(o.business_id) ?? 0, lat: o.businesses?.lat ?? null, lng: o.businesses?.lng ?? null,
    salon: o.businesses?.name ?? "", phone: o.businesses?.phone ?? null, address: o.ship_to, note: o.salon_note, boxes: o.hv_order_lines.reduce((a, l) => a + l.qty, 0), deliveredTo: o.delivered_to,
  }));
  const from = s?.ship_from as { lat?: number; lng?: number } | null;
  return orderStops(stops, from?.lat != null && from?.lng != null ? { lat: from.lat, lng: from.lng } : null);
}

export const mapLink = (a: Record<string, string> | null, lat: number | null, lng: number | null) =>
  a ? `https://maps.google.com/?daddr=${encodeURIComponent([a.line1, a.city, a.state, a.postal_code].filter(Boolean).join(", "))}` : lat != null && lng != null ? `https://maps.google.com/?daddr=${lat},${lng}` : null;
