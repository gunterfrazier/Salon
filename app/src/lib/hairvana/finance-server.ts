import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { applyPayment, bucketOf, healthScore, type Invoice, type LoyaltyRules, pointsFor } from "./finance";
import { orderEvent } from "./server";

export async function loyaltyRules(db: SupabaseClient): Promise<LoyaltyRules> {
  const { data } = await db.from("hv_settings").select("loyalty_on,loyalty_points_per_dollar,loyalty_redeem_points,loyalty_redeem_cents").maybeSingle();
  return { on: !!data?.loyalty_on, perDollar: data?.loyalty_points_per_dollar ?? 1, redeemPoints: data?.loyalty_redeem_points ?? 500, redeemCents: data?.loyalty_redeem_cents ?? 1000 };
}

export async function pointsBalance(db: SupabaseClient, businessId: string): Promise<number> {
  const { data } = await db.from("hv_loyalty").select("change").eq("business_id", businessId);
  return Math.max(0, (data ?? []).reduce((a, r) => a + (r.change as number), 0));
}

/** Gives a paid supply order its loyalty points (once). */
export async function awardPoints(db: SupabaseClient, orderId: string) {
  const r = await loyaltyRules(db);
  if (!r.on) return;
  const { data: o } = await db.from("hv_orders").select("id,number,business_id,subtotal_cents,payment_status,status,channel").eq("id", orderId).maybeSingle();
  if (!o || o.channel !== "supply" || o.payment_status !== "paid" || o.status === "cancelled") return;
  const pts = pointsFor(o.subtotal_cents, r);
  if (pts > 0) await db.from("hv_loyalty").insert({ business_id: o.business_id, change: pts, reason: `Order #${o.number}`, order_id: o.id }); // unique per order
}

/** Takes back points for a refunded or cancelled order. */
export async function revokePoints(db: SupabaseClient, orderId: string, by: string) {
  const { data: rows } = await db.from("hv_loyalty").select("business_id,change").eq("order_id", orderId);
  const net = (rows ?? []).reduce((a, r) => a + (r.change as number), 0);
  if (net > 0) await db.from("hv_loyalty").insert({ business_id: rows![0].business_id, change: -net, reason: "Order refunded", order_id: orderId, by_name: by });
}

/** Open invoices (orders on account not yet fully paid) for one salon or all. */
export async function openInvoices(db: SupabaseClient, businessId?: string) {
  let q = db.from("hv_orders").select("id,number,business_id,total_cents,paid_cents,due_on,created_at,businesses(name)").eq("payment_method", "terms").eq("payment_status", "invoiced").neq("status", "cancelled").eq("channel", "supply").order("due_on").limit(5000);
  if (businessId) q = q.eq("business_id", businessId);
  const { data } = await q;
  return (data ?? []).map((o) => ({ id: o.id as string, number: o.number as number, business_id: o.business_id as string, salon: (o.businesses as unknown as { name: string } | null)?.name ?? "", total: o.total_cents as number, paid: o.paid_cents as number, due_on: o.due_on as string | null, created_at: o.created_at as string }));
}

/**
 * Records a payment from a salon and applies it to its oldest invoices.
 * Anything left over goes on the account as credit for the next order.
 */
export async function recordSalonPayment(db: SupabaseClient, businessId: string, p: { amount: number; method: string; reference: string; receivedOn: string; note: string }, by: string) {
  const invoices = await openInvoices(db, businessId);
  const plan = applyPayment(p.amount, invoices as Invoice[]);
  const { data: pay, error } = await db.from("hv_payments").insert({ business_id: businessId, amount_cents: p.amount, method: p.method, reference: p.reference, received_on: p.receivedOn, note: p.note, by_name: by }).select("id,number").single();
  if (error || !pay) throw new Error("Couldn't save the payment.");
  const now = new Date().toISOString();
  for (const a of plan.applied) {
    const inv = invoices.find((i) => i.id === a.id)!;
    await db.from("hv_payment_applications").insert({ payment_id: pay.id, order_id: a.id, cents: a.cents });
    await db.from("hv_orders").update({ paid_cents: inv.paid + a.cents, ...(a.paidOff ? { payment_status: "paid", paid_at: now } : {}), updated_at: now }).eq("id", a.id);
    await orderEvent(db, a.id, a.paidOff ? "paid" : "partial_payment", `Payment #${pay.number} (${p.method}${p.reference ? ` ${p.reference}` : ""}): $${(a.cents / 100).toFixed(2)}${a.paidOff ? ", paid in full" : ""}.`, by);
    if (a.paidOff) await awardPoints(db, a.id);
  }
  if (plan.left > 0) await db.from("hv_credits").insert({ business_id: businessId, change_cents: plan.left, reason: `Overpayment, payment #${pay.number}`, by_name: by });
  return { number: pay.number as number, applied: plan.applied.length, left: plan.left };
}

/** Account health for every salon (or some), from orders, invoices, tickets and recent use of the app. */
export async function healthFor(db: SupabaseClient, today: string, only?: string[]) {
  const d = (n: number) => new Date(Date.parse(`${today}T12:00:00Z`) - n * 86_400_000).toISOString();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- any Supabase query builder
  const scope = (q: any) => (only ? q.in("business_id", only) : q) as PromiseLike<{ data: Record<string, any>[] | null }>;
  const [{ data: biz }, { data: orders }, invoices, { data: tickets }, { data: accts }, { data: appts }] = await Promise.all([
    only ? db.from("businesses").select("id,name,status").in("id", only) : db.from("businesses").select("id,name,status").eq("status", "active").limit(5000),
    scope(db.from("hv_orders").select("business_id,created_at,subtotal_cents,status").eq("channel", "supply").neq("status", "cancelled").neq("status", "awaiting_payment").order("created_at", { ascending: false }).limit(20000)),
    openInvoices(db),
    scope(db.from("support_tickets").select("business_id").in("status", ["new", "open", "waiting"]).limit(5000)),
    scope(db.from("hv_accounts").select("business_id,on_hold")),
    scope(db.from("appointments").select("business_id").gte("created_at", d(7)).limit(50000)),
  ]);
  
  return (biz ?? []).map((b) => {
    const mine = (orders ?? []).filter((o) => o.business_id === b.id);
    const inv = invoices.filter((i) => i.business_id === b.id);
    const spend = (from: number, to: number) => mine.filter((o) => o.created_at >= d(from) && o.created_at < d(to)).reduce((a, o) => a + (o.subtotal_cents as number), 0);
    const h = healthScore({
      today, lastOrderOn: mine[0]?.created_at?.slice(0, 10) ?? null, spend90: spend(90, 0), spendPrior90: spend(180, 90),
      overdue: inv.filter((i) => bucketOf(i.due_on, today) > 0).reduce((a, i) => a + i.total - i.paid, 0),
      overdue60: inv.filter((i) => bucketOf(i.due_on, today) >= 3).reduce((a, i) => a + i.total - i.paid, 0),
      openTickets: (tickets ?? []).filter((t) => t.business_id === b.id).length,
      onHold: !!(accts ?? []).find((a) => a.business_id === b.id)?.on_hold,
      activeStaff7d: (appts ?? []).filter((a) => a.business_id === b.id).length,
    });
    return { id: b.id as string, name: b.name as string, ...h, lastOrderOn: mine[0]?.created_at?.slice(0, 10) ?? null, spend90: spend(90, 0) };
  }).sort((a, b) => a.score - b.score || a.name.localeCompare(b.name));
}
