import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Lot } from "./warehouse";

/** Units held for open orders that haven't left the warehouse, by size. */
export async function reservedBy(db: SupabaseClient): Promise<Map<string, number>> {
  const { data } = await db.from("hv_order_lines").select("variant_id,qty,hv_orders!inner(status,stock_taken_at)").in("hv_orders.status", ["placed", "processing", "awaiting_payment"]).is("hv_orders.stock_taken_at", null);
  const m = new Map<string, number>();
  for (const r of data ?? []) if (r.variant_id) m.set(r.variant_id as string, (m.get(r.variant_id as string) ?? 0) + (r.qty as number));
  return m;
}

/** Units on open purchase orders not yet received, by size. */
export async function onOrderBy(db: SupabaseClient): Promise<Map<string, number>> {
  const { data } = await db.from("hv_po_lines").select("variant_id,qty,received_qty,hv_pos!inner(status)").in("hv_pos.status", ["sent", "partial"]);
  const m = new Map<string, number>();
  for (const r of data ?? []) m.set(r.variant_id as string, (m.get(r.variant_id as string) ?? 0) + Math.max(0, (r.qty as number) - (r.received_qty as number)));
  return m;
}

export async function lotsBy(db: SupabaseClient, variantIds?: string[]): Promise<Map<string, Lot[]>> {
  let q = db.from("hv_lots").select("id,variant_id,lot,expires_on,bin,on_hand,received_at").gt("on_hand", 0);
  if (variantIds) q = q.in("variant_id", variantIds);
  const { data } = await q.limit(20000);
  const m = new Map<string, Lot[]>();
  for (const l of (data ?? []) as Lot[]) m.set(l.variant_id, [...(m.get(l.variant_id) ?? []), l]);
  return m;
}
