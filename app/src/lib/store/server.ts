import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { pairCode } from "../screens/pairing";
import { productDelivery, type Delivery, type PaymentChoice, type ShippingAddress } from "./checkout";
import { mediaUrl } from "../media";
import { cleanBuyer, cleanCart, orderError, type ShopProduct } from "./rules";

// These are illustrative thumbnails for the seeded Intensity Salon catalog.
const demoImageSkus = new Set([
  "OLA-3", "OLA-4", "OLA-5", "RK-ABS", "RK-ASC",
  "MO-TR", "KN-V25", "BB-HIO", "MER-TOTE", "MER-SCR", "WB-OD",
]);

/** Products shown in the salon's online store: listed, for consumers, priced, not archived. */
export async function shopProducts(db: SupabaseClient, businessId: string, useDemoImages = false): Promise<ShopProduct[]> {
  const { data } = await db.from("products").select("id,name,brand,variant_label,catalog_group,catalog_type,price_cents,on_hand,sku,size,unit,storefront_delivery")
    .eq("business_id", businessId).eq("storefront_listed", true).eq("archived", false).not("price_cents", "is", null)
    .order("catalog_group", { nullsFirst: false }).order("name").limit(300);
  const rows = (data ?? []).filter((p) => p.catalog_type !== "professional");
  if (!rows.length) return [];
  const ids = rows.map((p) => p.id as string);
  const [{ data: photos }, { data: held }] = await Promise.all([
    db.from("product_photos").select("product_id,path,sort").in("product_id", ids).order("sort").order("created_at"),
    db.rpc("shop_reserved_stock", { p_products: ids }),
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
  for (const h of held ?? []) reserved.set(h.product_id as string, Number(h.quantity));
  return rows.map((p) => ({
    id: p.id as string, name: p.name as string, brand: p.brand as string, variant: (p.variant_label as string | null) ?? null,
    group: (p.catalog_group as string | null) ?? null, delivery: productDelivery(p.storefront_delivery), priceCents: p.price_cents as number,
    size: Number(p.size) > 0 && p.unit && p.unit !== "each" ? `${p.size} ${p.unit}` : null,
    available: Number(p.on_hand) - (reserved.get(p.id as string) ?? 0),
    photo: mediaUrl(photo.get(p.id)) ??
      (demoProducts.has(p.id) ? `/demo/shop/${p.sku.toLowerCase()}.webp` : null),
  }));
}

export type OrderInput = {
  items: { productId: string; qty: number }[];
  name: string;
  phone: string;
  email: string;
  source: string | null;
  expectedTotal: number;
  requestId: string;
  fulfillment: Delivery;
  payment: PaymentChoice;
  address: ShippingAddress | null;
};

type PlacedOrder = { ok: true; id: string; code: string; totalCents: number; expiresAt: string };
type OrderProblem = { ok: false; error: string; refresh?: boolean };

export const validOrderId = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

/** The database verifies current catalog, rates, availability and settings in one transaction. */
export async function reserveOrder(db: SupabaseClient, businessId: string, input: OrderInput, address: ShippingAddress | null, stripeAccount: string | null): Promise<PlacedOrder | OrderProblem> {
  if (!validOrderId(input.requestId) || !Number.isSafeInteger(input.expectedTotal) || input.expectedTotal < 0) {
    return { ok: false, error: "Review your bag and try again.", refresh: true };
  }
  const cart = cleanCart(input.items, new Set(Array.isArray(input.items) ? input.items.map((line) => line?.productId).filter(validOrderId) : []));
  if (!cart.ok) return cart;
  const buyer = cleanBuyer(input);
  if (!buyer.ok) return buyer;
  const source = typeof input.source === "string" ? input.source.slice(0, 120) : null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const code = pairCode();
    const { data: id, error } = await db.rpc("place_pickup_order", {
      p: {
        business_id: businessId, code, customer_name: buyer.value.name, phone: buyer.value.phone,
        email: buyer.value.email, source, items: cart.items, expected_total: input.expectedTotal,
        request_id: input.requestId, fulfillment: input.fulfillment, payment_choice: input.payment,
        shipping_address: address, stripe_account: stripeAccount,
      },
    });
    if (error) {
      if (error.code === "23505" && /code/.test(error.message)) continue;
      if (error.message === "Pickup price changed") {
        return { ok: false, error: "A price or shipping rate changed. Review the updated total.", refresh: true };
      }
      return { ok: false, error: orderError(error.message), refresh: /Delivery options changed|Payment options changed|no longer for sale|Only \d+ left/.test(error.message) };
    }
    const { data } = await db.from("shop_orders").select("code,total_cents,expires_at,status,payment_status,checkout_session_id")
      .eq("id", id).eq("business_id", businessId).single();
    if (!data || data.status === "cancelled" || (Date.parse(data.expires_at) <= Date.now()
      && (data.payment_status === "at_pickup" || (data.payment_status === "awaiting" && !data.checkout_session_id)))) {
      return { ok: false, error: "That checkout expired. Start a new checkout.", refresh: true };
    }
    return { ok: true, id, code: data.code, totalCents: data.total_cents, expiresAt: data.expires_at };
  }
  return { ok: false, error: orderError("") };
}

export interface StaffOrder {
  id: string;
  code: string;
  name: string;
  phone: string | null;
  email: string | null;
  status: "reserved" | "ready" | "picked_up" | "shipped" | "cancelled";
  payment: "at_pickup" | "awaiting" | "paid" | "refund_review";
  fulfillment: Delivery;
  address: ShippingAddress | null;
  tracking: string | null;
  shippingCents: number;
  taxCents: number;
  refundedCents: number;
  expired: boolean;
  totalCents: number;
  createdAt: string;
  expiresAt: string;
  lines: { name: string; qty: number; priceCents: number }[];
}

/** Pickup orders for the Sell page: open ones first, then the latest closed. */
export async function staffOrders(db: SupabaseClient, businessId: string, open: boolean): Promise<StaffOrder[]> {
  let q = db.from("shop_orders").select("id,code,customer_name,phone,email,status,total_cents,created_at,expires_at,checkout_session_id,fulfillment,payment_status,shipping_address,tracking,shipping_cents,sales_tax_cents,refunded_cents,shop_order_lines(name,qty,price_cents)").eq("business_id", businessId);
  q = open ? q.in("status", ["reserved", "ready"]) : q.in("status", ["picked_up", "shipped", "cancelled"]);
  const { data } = await q.order("created_at", { ascending: !open }).limit(open ? 100 : 30);
  const now = Date.now();
  return (data ?? []).map((o) => ({
    id: o.id as string, code: o.code as string, name: o.customer_name as string, phone: o.phone as string | null, email: o.email as string | null,
    status: o.status as StaffOrder["status"], payment: o.payment_status as StaffOrder["payment"],
    expired: ["reserved", "ready"].includes(o.status as string) && (o.payment_status === "at_pickup"
      || (o.payment_status === "awaiting" && !o.checkout_session_id)) && Date.parse(o.expires_at as string) <= now,
    fulfillment: o.fulfillment as Delivery, address: o.shipping_address as ShippingAddress | null, tracking: o.tracking as string | null,
    shippingCents: o.shipping_cents as number, taxCents: o.sales_tax_cents as number, refundedCents: o.refunded_cents as number,
    totalCents: o.total_cents as number, createdAt: o.created_at as string, expiresAt: o.expires_at as string,
    lines: ((o.shop_order_lines as { name: string; qty: number; price_cents: number }[]) ?? []).map((l) => ({ name: l.name, qty: l.qty, priceCents: l.price_cents })),
  }));
}
