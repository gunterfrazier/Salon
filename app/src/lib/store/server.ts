import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { pairCode } from "../screens/pairing";
import { mediaUrl } from "../media";
import { cleanBuyer, cleanCart, DEFAULT_HOLD_DAYS, orderError, type ShopProduct } from "./rules";

// These are illustrative thumbnails for the seeded Intensity Salon catalog.
const demoImageSkus = new Set([
  "OLA-3", "OLA-4", "OLA-5", "RK-ABS", "RK-ASC",
  "MO-TR", "KN-V25", "BB-HIO", "MER-TOTE", "MER-SCR", "WB-OD",
]);

/** Products shown in the salon's online store: listed, for consumers, priced, not archived. */
export async function shopProducts(db: SupabaseClient, businessId: string, useDemoImages = false): Promise<ShopProduct[]> {
  const { data } = await db.from("products").select("id,name,brand,variant_label,catalog_group,catalog_type,price_cents,on_hand,sku,size,unit")
    .eq("business_id", businessId).eq("storefront_listed", true).eq("archived", false).not("price_cents", "is", null)
    .order("catalog_group", { nullsFirst: false }).order("name").limit(300);
  const rows = (data ?? []).filter((p) => p.catalog_type !== "professional");
  if (!rows.length) return [];
  const ids = rows.map((p) => p.id as string);
  const [{ data: photos }, { data: held }] = await Promise.all([
    db.from("product_photos").select("product_id,path,sort").in("product_id", ids).order("sort").order("created_at"),
    db.from("shop_order_lines").select("product_id,qty,shop_orders!inner(status,expires_at)").in("product_id", ids)
      .in("shop_orders.status", ["reserved", "ready"]).gt("shop_orders.expires_at", new Date().toISOString()),
  ]);
  const photo = new Map<string, string>();
  for (const ph of photos ?? []) if (!photo.has(ph.product_id as string)) photo.set(ph.product_id as string, ph.path as string);
  const demoProducts = new Set<string>();
  if (useDemoImages) {
    const candidates = rows.filter((p) => demoImageSkus.has(p.sku) && !photo.has(p.id));
    if (candidates.length) {
      const { data: demoRows } = await db.from("demo_rows").select("row_id")
        .eq("business_id", businessId).eq("tbl", "products").in("row_id", candidates.map((p) => p.id));
      for (const row of demoRows ?? []) demoProducts.add(row.row_id);
    }
  }
  const reserved = new Map<string, number>();
  for (const h of held ?? []) reserved.set(h.product_id as string, (reserved.get(h.product_id as string) ?? 0) + (h.qty as number));
  return rows.map((p) => ({
    id: p.id as string, name: p.name as string, brand: p.brand as string, variant: (p.variant_label as string | null) ?? null,
    group: (p.catalog_group as string | null) ?? null, priceCents: p.price_cents as number,
    size: Number(p.size) > 0 && p.unit && p.unit !== "each" ? `${p.size} ${p.unit}` : null,
    available: Number(p.on_hand) - (reserved.get(p.id as string) ?? 0),
    photo: mediaUrl(photo.get(p.id)) ??
      (demoProducts.has(p.id) ? `/demo/shop/${p.sku.toLowerCase()}.webp` : null),
  }));
}

/** Place a pickup order. Prices and stock are checked again in the database. */
export async function placePickupOrder(db: SupabaseClient, businessId: string, input: { items: unknown; name: unknown; phone: unknown; email: unknown; source?: unknown; expectedTotal?: number }): Promise<{ ok: true; id: string; code: string; totalCents: number; expiresAt: string } | { ok: false; error: string; priceChanged?: boolean }> {
  const products = await shopProducts(db, businessId);
  const cart = cleanCart(input.items, new Set(products.map((p) => p.id)));
  if (!cart.ok) return cart;
  const buyer = cleanBuyer(input);
  if (!buyer.ok) return buyer;
  const source = typeof input.source === "string" ? input.source.slice(0, 120) : null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const code = pairCode();
    const { data, error } = await db.rpc("place_pickup_order", {
      p: { business_id: businessId, code, customer_name: buyer.value.name, phone: buyer.value.phone, email: buyer.value.email, source, hold_days: DEFAULT_HOLD_DAYS, items: cart.items, expected_total: input.expectedTotal },
    });
    if (error) {
      if (error.code === "23505" && /code/.test(error.message)) continue;
      if (error.message === "Pickup price changed") {
        return { ok: false, error: "A price changed. Review your updated total before reserving.", priceChanged: true };
      }
      return { ok: false, error: orderError(error.message) };
    }
    const { data: o } = await db.from("shop_orders").select("total_cents,expires_at").eq("id", data as string).single();
    return { ok: true, id: data as string, code, totalCents: (o?.total_cents as number) ?? 0, expiresAt: (o?.expires_at as string) ?? "" };
  }
  return { ok: false, error: orderError("") };
}

export interface StaffOrder {
  id: string;
  code: string;
  name: string;
  phone: string | null;
  email: string | null;
  status: "reserved" | "ready" | "picked_up" | "cancelled";
  expired: boolean;
  totalCents: number;
  createdAt: string;
  expiresAt: string;
  lines: { name: string; qty: number; priceCents: number }[];
}

/** Pickup orders for the Sell page: open ones first, then the latest closed. */
export async function staffOrders(db: SupabaseClient, businessId: string, open: boolean): Promise<StaffOrder[]> {
  let q = db.from("shop_orders").select("id,code,customer_name,phone,email,status,total_cents,created_at,expires_at,shop_order_lines(name,qty,price_cents)").eq("business_id", businessId);
  q = open ? q.in("status", ["reserved", "ready"]) : q.in("status", ["picked_up", "cancelled"]);
  const { data } = await q.order("created_at", { ascending: !open }).limit(open ? 100 : 30);
  const now = Date.now();
  return (data ?? []).map((o) => ({
    id: o.id as string, code: o.code as string, name: o.customer_name as string, phone: o.phone as string | null, email: o.email as string | null,
    status: o.status as StaffOrder["status"], expired: ["reserved", "ready"].includes(o.status as string) && Date.parse(o.expires_at as string) <= now,
    totalCents: o.total_cents as number, createdAt: o.created_at as string, expiresAt: o.expires_at as string,
    lines: ((o.shop_order_lines as { name: string; qty: number; price_cents: number }[]) ?? []).map((l) => ({ name: l.name, qty: l.qty, priceCents: l.price_cents })),
  }));
}
