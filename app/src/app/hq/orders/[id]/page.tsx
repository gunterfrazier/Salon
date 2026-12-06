/* eslint-disable @next/next/no-img-element -- delivery photos and signatures from private storage */
import Link from "next/link";
import { notFound } from "next/navigation";
import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";
import { hasRole } from "@/lib/hq/roles";
import { fmt, margin } from "@/lib/hairvana/catalog";
import { nextSteps, orderStatus } from "@/lib/hairvana/orders";
import { createAdminClient } from "@/lib/supabase/admin";
import HqOrderActions from "./HqOrderActions";
import ShipLabel from "./ShipLabel";
import VendorShipments from "./VendorShipments";
import StoreSalePanel from "./StoreSalePanel";
import PickupPanel from "./PickupPanel";

export const metadata = { title: "Order" };
export const dynamic = "force-dynamic";

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export default async function HqOrder({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireHq(["orders", "warehouse", "finance"]);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = createAdminClient();
  const { data: o } = await db.from("hv_orders").select("*,businesses(id,name,phone),hv_order_lines(sku,name,qty,unit_cents,line_cents,taxable,cost_cents,upc),hv_order_events(kind,note,by_name,at)").eq("id", id).maybeSingle();
  if (!o) notFound();
  const [{ data: vs }, { data: rets }, proof] = await Promise.all([
    db.from("hv_vendor_shipments").select("id,status,carrier,tracking,due_by,shipped_at,vendor_note,hv_vendors(name,email)").eq("order_id", id).order("sent_at"),
    db.from("hv_returns").select("id,number,status").eq("order_id", id).order("created_at"),
    o.delivery_photo || o.delivery_signature ? Promise.all([o.delivery_photo, o.delivery_signature].map(async (p) => (p ? (await db.storage.from("hairvana-private").createSignedUrl(p, 3600)).data?.signedUrl ?? null : null))) : Promise.resolve([null, null]),
  ]);
  const today = new Date().toISOString().slice(0, 10);
  const lockers = o.status === "ready_for_pickup" ? await (async () => {
    const [{ data: ls }, { data: used }] = await Promise.all([db.from("hv_lockers").select("id,label").eq("active", true).order("label"), db.from("hv_orders").select("locker_id").eq("status", "ready_for_pickup").not("locker_id", "is", null)]);
    const taken = new Set((used ?? []).map((u) => u.locker_id));
    return (ls ?? []).map((l) => ({ id: l.id as string, label: l.label as string, free: !taken.has(l.id) }));
  })() : [];
  const lines = o.hv_order_lines as { sku: string; name: string; qty: number; unit_cents: number; line_cents: number; taxable: boolean; cost_cents: number | null; upc: string | null }[];
  const events = [...(o.hv_order_events as { kind: string; note: string; by_name: string; at: string }[])].sort((a, b) => a.at.localeCompare(b.at));
  const b = o.businesses as { id: string; name: string; phone: string | null } | null;
  const to = o.ship_to as Record<string, string> | null;
  const seesCost = hasRole(staff.roles, ["finance", "catalog"], "view");
  const cost = lines.reduce((a, l) => a + (l.cost_cents ?? 0) * l.qty, 0);
  const canMove = hasRole(staff.roles, ["orders", "warehouse"]);
  const canPay = hasRole(staff.roles, ["orders", "finance"]);
  return (
    <HqShell staff={staff} current="/hq/orders">
      <main className="mx-auto grid max-w-6xl gap-5 px-4 py-6 lg:grid-cols-[1fr_20rem]">
        <div className="min-w-0 space-y-4">
          <nav className="print:hidden"><Link href="/hq/orders" className="text-sm font-semibold underline">Orders</Link></nav>
          <header>
            <h1 className="text-2xl font-semibold">Order #{o.number}{o.channel === "store" ? <span className="ml-2 align-middle text-sm font-semibold text-violet-700 dark:text-violet-300">store sale {o.store_code}</span> : null}</h1>
            <p className="text-sm text-muted">{b?.name} · placed {when(o.created_at)} by {o.placed_by_name} · <strong className="text-foreground">{orderStatus(o.status).hq}</strong></p>
          </header>
          {o.salon_note && <p className="rounded-xl border border-line bg-surface p-3 text-sm"><strong>Salon note:</strong> {o.salon_note}</p>}
          <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
            <table className="w-full min-w-[32rem] text-sm">
              <thead className="text-left text-xs text-muted"><tr className="border-b border-line"><th className="p-2.5 font-medium">Item</th><th className="p-2.5 text-right font-medium">Qty</th><th className="p-2.5 text-right font-medium">Each</th><th className="p-2.5 text-right font-medium">Total</th>{seesCost && <th className="p-2.5 text-right font-medium">Margin</th>}</tr></thead>
              <tbody>{lines.map((l) => <tr key={l.sku} className="border-b border-line"><td className="p-2.5">{l.name}<span className="block font-mono text-xs text-muted">{l.sku}{l.upc ? ` · ${l.upc}` : ""}{l.taxable ? "" : " · resale, no tax"}</span></td><td className="p-2.5 text-right text-base font-semibold tabular-nums">{l.qty}</td><td className="p-2.5 text-right tabular-nums">{fmt(l.unit_cents)}</td><td className="p-2.5 text-right tabular-nums">{fmt(l.line_cents)}</td>{seesCost && <td className="p-2.5 text-right text-xs tabular-nums">{margin(l.cost_cents, l.unit_cents) ?? "—"}%</td>}</tr>)}</tbody>
              <tfoot>
                <tr><td colSpan={3} className="p-2.5 text-right">Subtotal</td><td className="p-2.5 text-right tabular-nums">{fmt(o.subtotal_cents)}</td>{seesCost && <td className="p-2.5 text-right text-xs tabular-nums">{margin(cost, o.subtotal_cents) ?? "—"}%</td>}</tr>
                <tr><td colSpan={3} className="p-2.5 text-right">Shipping</td><td className="p-2.5 text-right tabular-nums">{fmt(o.shipping_cents)}</td></tr>
                <tr><td colSpan={3} className="p-2.5 text-right">Tax</td><td className="p-2.5 text-right tabular-nums">{fmt(o.tax_cents)}</td></tr>
                {o.credit_cents > 0 && <tr><td colSpan={3} className="p-2.5 text-right">Account credit</td><td className="p-2.5 text-right tabular-nums">−{fmt(o.credit_cents)}</td></tr>}
                <tr className="font-semibold"><td colSpan={3} className="p-2.5 text-right">{o.credit_cents > 0 ? "To pay" : "Total"}</td><td className="p-2.5 text-right tabular-nums">{fmt(o.total_cents)}</td></tr>
              </tfoot>
            </table>
          </div>
          {!!vs?.length && <VendorShipments canSend={canMove} today={today} rows={vs.map((v) => ({ id: v.id, status: v.status, carrier: v.carrier, tracking: v.tracking, dueBy: v.due_by, shippedAt: v.shipped_at, note: v.vendor_note, vendor: (v.hv_vendors as unknown as { name: string; email: string } | null)?.name ?? "Vendor", email: (v.hv_vendors as unknown as { email: string } | null)?.email ?? "" }))} />}
          {!!rets?.length && <p className="text-sm">Returns: {rets.map((r, i) => <span key={r.id}>{i ? ", " : ""}<Link className="font-semibold underline" href={`/hq/returns/${r.id}`}>#{r.number}</Link> ({r.status})</span>)}</p>}
          <ol className="space-y-1 text-xs text-muted">{events.map((e, i) => <li key={i}>{when(e.at)} · {e.note || e.kind}{e.by_name ? ` · ${e.by_name}` : ""}</li>)}</ol>
        </div>
        <aside className="space-y-3 text-sm">
          <div className="flex flex-wrap gap-2 print:hidden">
            <Link href={`/hq/orders/${o.id}/pick`} className="rounded-full border border-line px-4 py-2 font-semibold">Pick list and packing slip</Link>
            {o.label_url && <a href={o.label_url} target="_blank" rel="noreferrer" className="rounded-full border border-line px-4 py-2 font-semibold">Print label</a>}
          </div>
          {canMove && o.status === "processing" && o.fulfillment === "ship" && !o.label_url && <section className="rounded-2xl border border-line bg-surface p-3"><ShipLabel orderId={o.id} /></section>}
          {o.status === "ready_for_pickup" && <PickupPanel orderId={o.id} code={o.pickup_code} lockerId={o.locker_id} lockers={lockers} canEdit={canMove} />}
          {o.channel === "store" && <StoreSalePanel id={o.id} canEdit={canMove || canPay} salon={b?.name ?? "the salon"} customer={o.customer as { name: string; email: string; phone?: string } | null} money={{ subtotal: o.subtotal_cents, shipping: o.shipping_cents, tax: o.tax_cents, wholesale: o.wholesale_cents ?? 0, freight: o.freight_cents, label: o.label_cost_cents, payableOn: o.payable_on, payout: o.payout_id, refunded: o.payment_status === "refunded" }} />}
          <HqOrderActions id={o.id} steps={canMove ? nextSteps(o.status, o.fulfillment) : []} fulfillment={o.fulfillment} canPay={canPay} paymentMethod={o.payment_method} paymentStatus={o.payment_status} note={o.hq_note} />
          <section className="space-y-1 rounded-2xl border border-line bg-surface p-3">
            <h2 className="font-semibold">{o.fulfillment === "pickup" ? "Pickup" : o.fulfillment === "delivery" ? "Local delivery to" : "Ship to"}</h2>
            {to ? <p>{[to.name, to.line1, to.line2, `${to.city}, ${to.state} ${to.postal_code}`].filter(Boolean).map((x) => <span key={x} className="block">{x}</span>)}</p> : <p className="text-muted">Salon picks up.</p>}
            {o.delivery_on && <p className="pt-1">Delivery day: <strong>{new Date(`${o.delivery_on}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" })}</strong></p>}
            {o.delivered_to && <p className="pt-1">Received by <strong>{o.delivered_to}</strong>{o.delivery_note ? ` · ${o.delivery_note}` : ""}</p>}
            {(proof[0] || proof[1]) && <div className="flex gap-2 pt-1">{proof[0] && <a href={proof[0]} target="_blank" rel="noreferrer"><img src={proof[0]} alt="Delivery photo" className="h-20 w-20 rounded-lg border border-line object-cover" /></a>}{proof[1] && <img src={proof[1]} alt="Signature" className="h-20 rounded-lg border border-line bg-white object-contain" />}</div>}
            {o.tracking && <p className="pt-1">Tracking: <strong>{o.carrier ? `${o.carrier.toUpperCase()} ` : ""}{o.tracking}</strong></p>}
          </section>
          <section className="space-y-1 rounded-2xl border border-line bg-surface p-3">
            <h2 className="font-semibold">Payment</h2>
            <p>{o.payment_method === "terms" ? `On account${o.due_on ? `, due ${o.due_on}` : ""}` : "Card or bank (Stripe)"} · {o.payment_status}</p>
          </section>
          <section className="space-y-1 rounded-2xl border border-line bg-surface p-3">
            <h2 className="font-semibold">{b?.name}</h2>
            <p className="text-muted">{o.placed_by_name}{o.placed_by_email ? <> · <a className="underline" href={`mailto:${o.placed_by_email}`}>{o.placed_by_email}</a></> : null}{b?.phone ? <> · <a className="underline" href={`tel:${b.phone}`}>{b.phone}</a></> : null}</p>
            {b && <Link href={`/hq/salons/${b.id}`} className="font-semibold underline">Salon details</Link>}
          </section>
        </aside>
      </main>
    </HqShell>
  );
}
