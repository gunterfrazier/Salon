"use server";

import { revalidatePath } from "next/cache";
import { denied, featureOff, getContext } from "@/lib/context";
import { validOrderId } from "@/lib/store/server";
import { createAdminClient } from "@/lib/supabase/admin";

type Result = { ok: true; message?: string } | { ok: false; error: string };
const METHODS = new Set(["cash", "venmo_direct", "cash_app_direct", "zelle", "paypal_me", "apple_cash", "other"]);

const refresh = () => {
  revalidatePath("/app/sell/orders");
  revalidatePath("/app/inventory");
};

/** Bagged and waiting at the front desk. */
export async function markReady(id: string): Promise<Result> {
  const ctx = await getContext();
  const featureBlock = featureOff(ctx, "storefront");
  if (featureBlock) return featureBlock;
  const no = denied(ctx, "sell");
  if (no) return no;
  if (!validOrderId(id)) return { ok: false, error: "Order not found." };
  const now = new Date().toISOString();
  const { data, error } = await createAdminClient().from("shop_orders").update({ status: "ready", ready_at: now })
    .eq("business_id", ctx.business.id).eq("id", id).eq("status", "reserved").eq("fulfillment", "pickup")
    .or(`payment_status.eq.paid,and(payment_status.eq.at_pickup,expires_at.gt.${now})`).select("id");
  if (error) return { ok: false, error: error.message };
  if (!data?.length) return { ok: false, error: "That order changed. Refresh." };
  refresh();
  return { ok: true, message: "Marked ready." };
}

/** Picked up and paid: records the retail sale (stock and money) and closes the order. */
export async function completePickup(id: string, method: string, reference: string): Promise<Result> {
  const ctx = await getContext();
  const featureBlock = featureOff(ctx, "storefront");
  if (featureBlock) return featureBlock;
  const no = denied(ctx, "sell");
  if (no) return no;
  if (!validOrderId(id) || (method && !METHODS.has(method))) return { ok: false, error: "Pick how they paid." };
  const { error } = await createAdminClient().rpc("complete_pickup", { p_order: id, p_business: ctx.business.id, p_method: method || null, p_reference: reference.trim().slice(0, 120) || null });
  if (error) return { ok: false, error: /already closed/.test(error.message) ? "That order is already closed." : /not found/i.test(error.message) ? "A product on this order is no longer in inventory. Ring it up on the Sell page instead." : error.message };
  refresh();
  revalidatePath("/app/reports");
  return { ok: true, message: "Pickup completed." };
}

/** Cancel: the held items go back on the shelf. */
export async function cancelOrder(id: string): Promise<Result> {
  const ctx = await getContext();
  const featureBlock = featureOff(ctx, "storefront");
  if (featureBlock) return featureBlock;
  const no = denied(ctx, "sell");
  if (no) return no;
  if (!validOrderId(id)) return { ok: false, error: "Order not found." };
  const { data, error } = await createAdminClient().from("shop_orders").update({ status: "cancelled", cancelled_at: new Date().toISOString() })
    .eq("business_id", ctx.business.id).eq("id", id).eq("payment_status", "at_pickup").in("status", ["reserved", "ready"]).select("id");
  if (error) return { ok: false, error: error.message };
  if (!data?.length) return { ok: false, error: "That order is already closed." };
  refresh();
  return { ok: true, message: "Cancelled. The items are back in stock." };
}

export async function markShipped(id: string, tracking: string): Promise<Result> {
  const ctx = await getContext();
  const block = featureOff(ctx, "storefront") ?? denied(ctx, "sell");
  if (block) return block;
  if (!validOrderId(id)) return { ok: false, error: "Order not found." };
  const { data, error } = await createAdminClient().from("shop_orders")
    .update({ status: "shipped", shipped_at: new Date().toISOString(), tracking: tracking.trim().slice(0, 120) || null })
    .eq("business_id", ctx.business.id).eq("id", id).eq("fulfillment", "shipping").eq("payment_status", "paid")
    .eq("status", "reserved").select("id").maybeSingle();
  if (error || !data) return { ok: false, error: "That order can't be marked shipped. Check its payment and fulfillment status." };
  refresh();
  return { ok: true, message: "Order marked shipped." };
}
