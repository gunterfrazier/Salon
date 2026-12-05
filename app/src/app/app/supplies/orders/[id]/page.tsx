import Link from "next/link";
import { notFound } from "next/navigation";
import { StaffShell } from "@/components/StaffShell";
import { requirePermission } from "@/lib/context";
import { fmt } from "@/lib/hairvana/catalog";
import { orderStatus } from "@/lib/hairvana/orders";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkPayment } from "../../actions";
import OrderActions from "./OrderActions";

export const metadata = { title: "Supply order" };
export const dynamic = "force-dynamic";

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const TRACK: Record<string, (t: string) => string> = {
  usps: (t) => `https://tools.usps.com/go/TrackConfirmAction?tLabels=${t}`,
  ups: (t) => `https://www.ups.com/track?tracknum=${t}`,
  fedex: (t) => `https://www.fedex.com/fedextrack/?trknbr=${t}`,
};

export default async function SupplyOrder({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ paid?: string; placed?: string }> }) {
  const ctx = await requirePermission("inventory.order");
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  if (sp.paid) await checkPayment(id);
  const db = createAdminClient();
  const { data: o } = await db.from("hv_orders").select("id,number,status,payment_method,payment_status,fulfillment,ship_to,subtotal_cents,tax_cents,shipping_cents,total_cents,due_on,salon_note,carrier,tracking,created_at,received_at,placed_by_name,hv_order_lines(sku,name,qty,unit_cents,line_cents,taxable),hv_order_events(kind,note,at)").eq("id", id).eq("business_id", ctx.business.id).maybeSingle();
  if (!o) notFound();
  const lines = o.hv_order_lines as { sku: string; name: string; qty: number; unit_cents: number; line_cents: number; taxable: boolean }[];
  const events = [...(o.hv_order_events as { kind: string; note: string; at: string }[])].sort((a, b) => a.at.localeCompare(b.at));
  const to = o.ship_to as Record<string, string> | null;
  const track = o.tracking && TRACK[o.carrier.toLowerCase()] ? TRACK[o.carrier.toLowerCase()](o.tracking) : null;
  return (
    <StaffShell current="/app/supplies">
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-5 print:max-w-none print:p-0">
        <nav className="print:hidden"><Link href="/app/supplies/orders" className="text-sm font-semibold underline">Supply orders</Link></nav>
        {sp.placed && <p role="status" className="rounded-xl border border-line bg-surface p-3 text-sm print:hidden">Thanks! Your order is in. We&rsquo;ll let you know when it ships.</p>}
        <header className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-sm text-muted">Hairvana · {ctx.business.name}</p>
            <h1 className="text-2xl font-semibold">Order #{o.number}</h1>
            <p className="text-sm text-muted">Placed {when(o.created_at)} by {o.placed_by_name} · <strong className="text-foreground">{orderStatus(o.status).salon}</strong></p>
          </div>
        </header>
        {o.tracking && <p className="rounded-xl border border-line bg-surface p-3 text-sm">{o.carrier ? `${o.carrier.toUpperCase()} ` : ""}tracking: {track ? <a href={track} target="_blank" rel="noreferrer" className="font-semibold underline">{o.tracking}</a> : <strong>{o.tracking}</strong>}</p>}
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted"><tr className="border-b border-line"><th className="p-2.5 font-medium">Item</th><th className="p-2.5 text-right font-medium">Qty</th><th className="p-2.5 text-right font-medium">Each</th><th className="p-2.5 text-right font-medium">Total</th></tr></thead>
            <tbody>{lines.map((l) => <tr key={l.sku} className="border-b border-line"><td className="p-2.5">{l.name}<span className="block text-xs text-muted">{l.sku}{l.taxable ? "" : " · tax-exempt"}</span></td><td className="p-2.5 text-right tabular-nums">{l.qty}</td><td className="p-2.5 text-right tabular-nums">{fmt(l.unit_cents)}</td><td className="p-2.5 text-right tabular-nums">{fmt(l.line_cents)}</td></tr>)}</tbody>
            <tfoot className="text-sm">
              <tr><td colSpan={3} className="p-2.5 text-right">Subtotal</td><td className="p-2.5 text-right tabular-nums">{fmt(o.subtotal_cents)}</td></tr>
              <tr><td colSpan={3} className="p-2.5 text-right">{o.fulfillment === "pickup" ? "Pickup" : o.fulfillment === "delivery" ? "Delivery" : "Shipping"}</td><td className="p-2.5 text-right tabular-nums">{o.shipping_cents ? fmt(o.shipping_cents) : "Free"}</td></tr>
              <tr><td colSpan={3} className="p-2.5 text-right">Sales tax</td><td className="p-2.5 text-right tabular-nums">{fmt(o.tax_cents)}</td></tr>
              <tr className="font-semibold"><td colSpan={3} className="p-2.5 text-right">Total</td><td className="p-2.5 text-right tabular-nums">{fmt(o.total_cents)}</td></tr>
            </tfoot>
          </table>
        </div>
        <section className="grid gap-3 text-sm sm:grid-cols-2">
          <div className="rounded-2xl border border-line bg-surface p-3"><h2 className="font-semibold">{o.fulfillment === "pickup" ? "Pickup" : "Deliver to"}</h2>{to ? <p className="text-muted">{[to.name, to.line1, to.line2, `${to.city}, ${to.state} ${to.postal_code}`].filter(Boolean).join(", ")}</p> : <p className="text-muted">From Hairvana. We&rsquo;ll tell you when it&rsquo;s ready.</p>}</div>
          <div className="rounded-2xl border border-line bg-surface p-3"><h2 className="font-semibold">Payment</h2><p className="text-muted">{o.payment_method === "terms" ? `On account${o.due_on ? `, due ${new Date(`${o.due_on}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" })}` : ""} · ${o.payment_status === "paid" ? "paid" : "invoiced"}` : o.payment_status === "paid" ? "Paid online" : o.status === "awaiting_payment" ? "Not paid yet" : "Bank payment clearing"}</p></div>
        </section>
        {events.length > 0 && <ol className="space-y-1 text-xs text-muted">{events.map((e, i) => <li key={i}>{when(e.at)} · {e.note || e.kind}</li>)}</ol>}
        <OrderActions id={o.id} status={o.status} received={!!o.received_at} />
      </main>
    </StaffShell>
  );
}
