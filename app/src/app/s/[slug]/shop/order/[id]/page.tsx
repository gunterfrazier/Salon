import Link from "next/link";
import { notFound } from "next/navigation";
import { loadSalonProfile } from "@/lib/data/salon-profile";
import { money } from "@/lib/format";
import { validOrderId } from "@/lib/store/server";
import { getPaymentOrder, openOrderPayment, syncOrderPayment } from "@/lib/store/stripe";
import { createAdminClient } from "@/lib/supabase/admin";

export default async function ShopOrderPage({ params, searchParams }: {
  params: Promise<{ slug: string; id: string }>; searchParams: Promise<{ back?: string }>;
}) {
  const { slug, id } = await params;
  const salon = validOrderId(id) ? await loadSalonProfile(slug) : null;
  if (!salon) notFound();
  const db = createAdminClient();
  const order = await getPaymentOrder(db, id, salon.id);
  if (!order?.checkout_session_id) notFound();
  if (order.payment_status === "awaiting") await syncOrderPayment(db, order).catch(() => undefined);
  const { data } = await db.from("shop_orders").select("status,payment_status,total_cents,shipping_cents,sales_tax_cents,tracking").eq("id", id).single();
  const paid = data?.payment_status === "paid";
  const cancelled = data?.status === "cancelled";
  const reviewing = data?.payment_status === "refund_review";
  const back = (await searchParams).back === "1";
  const retry = (back && !paid && !cancelled && !reviewing)
    ? await openOrderPayment(db, order, salon.slug, null).catch(() => null) : null;
  const title = reviewing ? "Contact the salon about this order" : paid ? "Payment received" : cancelled ? "Checkout expired" : retry ? "Payment incomplete" : "Checking your payment";
  return <main className="mx-auto max-w-lg space-y-4 px-4 py-10">
    <h1 className="font-display text-3xl">{title}</h1>
    <p>Order <strong className="font-mono">{order.code}</strong> · {salon.name}</p>
    {paid && <>
      <p>{money(data.total_cents)} paid{data.shipping_cents > 0 ? ` · ${money(data.shipping_cents)} shipping` : ""}{data.sales_tax_cents > 0 ? ` · ${money(data.sales_tax_cents)} sales tax` : ""}.</p>
      <p>{order.fulfillment === "shipping"
        ? data.status === "shipped" ? `Your order has shipped.${data.tracking ? ` Tracking number ${data.tracking}.` : ""}` : "The salon will prepare your shipment."
        : data.status === "picked_up" ? "Your order was picked up." : "Give the front desk your order code when you pick up."}</p>
    </>}
    {retry ? <a className="staff-primary" href={retry}>Resume card payment</a> :
      !paid && !cancelled && !reviewing && <p>Refresh to check the status before paying again.</p>}
    <Link className="staff-control" href={paid ? `/s/${salon.slug}/shop?ordered=${id}` : `/s/${salon.slug}/shop`}>Back to shop</Link>
  </main>;
}
