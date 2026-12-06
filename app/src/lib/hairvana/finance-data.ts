import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { QbOrder, TaxOrder } from "./finance";

const range = (from: string, to: string) => [`${from}T00:00:00`, `${to}T23:59:59.999`] as const;

/** Orders in a date range for the tax report (sales with and without tax, by ship-to state). */
export async function taxRows(db: SupabaseClient, from: string, to: string): Promise<TaxOrder[]> {
  const [a, b] = range(from, to);
  const { data } = await db.from("hv_orders").select("created_at,channel,fulfillment,ship_to,subtotal_cents,shipping_cents,tax_cents,payment_status,status,businesses(state)").gte("created_at", a).lte("created_at", b).not("status", "in", "(cancelled,awaiting_payment)").neq("payment_status", "refunded").limit(20000);
  return (data ?? []).map((o) => {
    const state = ((o.ship_to as { state?: string } | null)?.state || (o.businesses as unknown as { state: string | null } | null)?.state || "??").toUpperCase();
    const sale = (o.subtotal_cents as number);
    return { state, month: (o.created_at as string).slice(0, 7), channel: o.channel as string, taxable: o.tax_cents ? sale : 0, exempt: o.tax_cents ? 0 : sale, tax: o.tax_cents as number };
  });
}

/** Orders in a range shaped for QuickBooks (customer = salon; store sales say so in the memo). */
export async function qbOrders(db: SupabaseClient, from: string, to: string): Promise<QbOrder[]> {
  const [a, b] = range(from, to);
  const { data } = await db.from("hv_orders").select("number,created_at,due_on,payment_method,channel,store_code,shipping_cents,tax_cents,customer,businesses(name),hv_order_lines(name,sku,qty,unit_cents,taxable)").gte("created_at", a).lte("created_at", b).not("status", "in", "(cancelled,awaiting_payment)").neq("payment_status", "refunded").order("number").limit(20000);
  return (data ?? []).map((o) => ({
    number: o.number as number, customer: (o.businesses as unknown as { name: string } | null)?.name ?? "Salon", date: o.created_at as string, due: o.due_on as string | null,
    terms: o.payment_method === "terms" ? "Net" : "Due on receipt", channel: o.channel as string, shipping: o.shipping_cents as number, tax: o.tax_cents as number,
    memo: o.channel === "store" ? `Store sale ${o.store_code ?? ""} for ${(o.customer as { name?: string } | null)?.name ?? "client"} (paid by card)` : o.payment_method === "terms" ? "" : "Paid by card",
    lines: (o.hv_order_lines as { name: string; sku: string; qty: number; unit_cents: number; taxable: boolean }[]).map((l) => ({ name: l.name, sku: l.sku, qty: l.qty, rate: l.unit_cents, taxable: l.taxable })),
  }));
}

export async function qbPaymentRows(db: SupabaseClient, from: string, to: string) {
  const { data } = await db.from("hv_payments").select("number,received_on,method,reference,amount_cents,businesses(name),hv_payment_applications(hv_orders(number))").gte("received_on", from).lte("received_on", to).order("number").limit(20000);
  return (data ?? []).map((p) => ({ number: p.number as number, customer: (p.businesses as unknown as { name: string } | null)?.name ?? "Salon", date: p.received_on as string, method: p.method as string, reference: p.reference as string, amount: p.amount_cents as number, invoices: (p.hv_payment_applications as unknown as { hv_orders: { number: number } | null }[]).map((x) => x.hv_orders?.number ?? 0).filter(Boolean) }));
}
