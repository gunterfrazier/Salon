"use server";

import { moveOrder, tellSalonAboutOrder, vendorTokenHash } from "@/lib/hairvana/order-flow";
import { orderEvent } from "@/lib/hairvana/server";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * A vendor enters tracking for their part of an order. When every part of the
 * order is with a carrier (vendor parts shipped and nothing left for our
 * warehouse), the order itself is marked shipped.
 */
export async function markVendorShipped(token: string, input: { carrier: string; tracking: string; note: string }): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!/^[0-9a-f]{64}$/.test(token)) return { ok: false, error: "This link isn't valid." };
  const tracking = String(input.tracking ?? "").replace(/\s/g, "").slice(0, 60);
  if (tracking.length < 6) return { ok: false, error: "Enter the full tracking number." };
  const carrier = ["ups", "fedex", "usps", "other"].includes(input.carrier) ? input.carrier : "other";
  const db = createAdminClient();
  const { data: s } = await db.from("hv_vendor_shipments").select("id,status,order_id,tracking,hv_vendors(name)").eq("token_hash", vendorTokenHash(token)).maybeSingle();
  if (!s || s.status === "cancelled") return { ok: false, error: "This order is no longer open." };
  const vendor = (s.hv_vendors as unknown as { name: string } | null)?.name ?? "The vendor";
  const first = s.status === "sent";
  await db.from("hv_vendor_shipments").update({ status: "shipped", carrier, tracking, vendor_note: String(input.note ?? "").trim().slice(0, 500), shipped_at: first ? new Date().toISOString() : undefined }).eq("id", s.id);
  await orderEvent(db, s.order_id, "vendor_shipped", `${vendor} ${first ? "shipped their part" : "updated tracking"}: ${carrier.toUpperCase()} ${tracking}.${input.note?.trim() ? ` Note: ${input.note.trim().slice(0, 200)}` : ""}`, vendor);

  const [{ data: o }, { data: open }, { data: lines }] = await Promise.all([
    db.from("hv_orders").select("id,number,status,placed_by_email").eq("id", s.order_id).single(),
    db.from("hv_vendor_shipments").select("id").eq("order_id", s.order_id).eq("status", "sent"),
    db.from("hv_order_lines").select("hv_variants(hv_products(fulfilled_by))").eq("order_id", s.order_id),
  ]);
  const allVendor = (lines ?? []).every((l) => (l.hv_variants as unknown as { hv_products: { fulfilled_by: string } | null } | null)?.hv_products?.fulfilled_by === "vendor");
  if (first && o && o.status === "processing" && allVendor && !open?.length) {
    await moveOrder(db, o.id, "shipped", vendor, { carrier, tracking });
  } else if (first && o) {
    await tellSalonAboutOrder(o, "part of it shipped", `Part of your order is coming straight from ${vendor}. Tracking: ${carrier.toUpperCase()} ${tracking}.`);
  }
  return { ok: true };
}
