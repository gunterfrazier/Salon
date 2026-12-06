import Link from "next/link";
import { StaffShell } from "@/components/StaffShell";
import { requirePermission } from "@/lib/context";
import { fmt } from "@/lib/hairvana/catalog";
import { loadSettings } from "@/lib/hairvana/server";
import { listingCatalog } from "@/lib/hairvana/store-server";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIn } from "@/lib/time/zone";
import ListingsEditor from "./ListingsEditor";

export const metadata = { title: "Hairvana products in your shop" };
export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { placed: "Paid, being packed", processing: "Being packed", shipped: "Shipped", delivered: "Delivered", cancelled: "Cancelled" };

/** Hairvana products this salon sells online: prices, sales and monthly statements. */
export default async function HairvanaInStore() {
  const ctx = await requirePermission("settings.payments");
  const db = createAdminClient();
  const [rows, s, { data: sales }, { data: payouts }] = await Promise.all([
    listingCatalog(db, ctx.business.id, todayIn(ctx.business.timezone)),
    loadSettings(db),
    db.from("hv_orders").select("id,number,store_code,status,payment_status,customer,subtotal_cents,shipping_cents,wholesale_cents,freight_cents,label_cost_cents,share_cents,payable_on,payout_id,created_at").eq("business_id", ctx.business.id).eq("channel", "store").neq("status", "awaiting_payment").order("created_at", { ascending: false }).limit(100),
    db.from("hv_payouts").select("id,number,status,amount_cents,period_end,method,reference,paid_at").eq("business_id", ctx.business.id).neq("status", "void").order("created_at", { ascending: false }).limit(24),
  ]);
  const share = (o: NonNullable<typeof sales>[number]) => o.share_cents ?? o.subtotal_cents + o.shipping_cents - (o.wholesale_cents ?? 0) - (o.freight_cents ?? o.label_cost_cents ?? 0);
  const pending = (sales ?? []).filter((o) => !o.payout_id && o.payment_status === "paid" && o.status !== "cancelled").reduce((a, o) => a + share(o), 0);
  const card = "rounded-2xl border border-line bg-surface p-4";
  return (
    <StaffShell current="/app/settings">
      <main className="mx-auto max-w-4xl space-y-5 px-4 py-5">
        <nav><Link href="/app/settings/store" className="text-sm font-semibold underline">Online store</Link></nav>
        <header>
          <h1 className="text-2xl font-semibold">Hairvana products in your shop</h1>
          <p className="max-w-2xl text-sm text-muted">List Hairvana products in your online store with no inventory. Clients pay Hairvana, Hairvana ships to them, and you get paid the difference: your price and the shipping the client paid, less your wholesale cost, the real freight and sales tax. Statements go out monthly, 30 days after delivery.</p>
        </header>
        <section className="grid gap-3 sm:grid-cols-3">
          <div className={card}><p className="text-sm text-muted">Coming to you</p><p className="mt-1 text-xl font-semibold tabular-nums">{fmt(pending)}</p><p className="text-xs text-muted">Estimated, before final freight</p></div>
          <div className={card}><p className="text-sm text-muted">Listed</p><p className="mt-1 text-xl font-semibold tabular-nums">{rows.filter((r) => r.active).length}</p></div>
          <div className={card}><p className="text-sm text-muted">Client shipping</p><p className="mt-1 font-semibold">{fmt(s.storeShipCents)}{s.storeFreeOverCents ? `, free over ${fmt(s.storeFreeOverCents)}` : ""}</p><p className="text-xs text-muted">Set by Hairvana</p></div>
        </section>
        <ListingsEditor rows={rows} />
        <section className={card}>
          <h2 className="font-semibold">Sales</h2>
          {!sales?.length ? <p className="mt-1 text-sm text-muted">No sales yet.</p> : (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[34rem] text-sm">
                <thead className="text-left text-xs text-muted"><tr className="border-b border-line"><th className="py-2 font-medium">Order</th><th className="py-2 font-medium">Client</th><th className="py-2 font-medium">Status</th><th className="py-2 text-right font-medium">Sale</th><th className="py-2 text-right font-medium">Your share</th></tr></thead>
                <tbody>{sales.map((o) => {
                  const refunded = o.payment_status === "refunded";
                  return <tr key={o.id} className="border-b border-line last:border-0"><td className="py-2 font-mono">{o.store_code}<span className="block font-sans text-xs text-muted">{new Date(o.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span></td><td className="py-2">{(o.customer as { name?: string } | null)?.name}</td><td className="py-2">{refunded ? "Refunded" : STATUS[o.status] ?? o.status}{o.payable_on && !o.payout_id && !refunded ? <span className="block text-xs text-muted">payable {o.payable_on}</span> : null}</td><td className="py-2 text-right tabular-nums">{fmt(o.subtotal_cents + o.shipping_cents)}</td><td className="py-2 text-right tabular-nums">{refunded ? "—" : fmt(share(o))}{o.payout_id ? <span className="block text-xs text-muted">on a statement</span> : null}</td></tr>;
                })}</tbody>
              </table>
            </div>
          )}
        </section>
        <section className={card}>
          <h2 className="font-semibold">Statements</h2>
          {!payouts?.length ? <p className="mt-1 text-sm text-muted">Your first statement comes the month after your first delivery clears 30 days.</p> : (
            <ul className="mt-1 divide-y divide-line text-sm">{payouts.map((p) => <li key={p.id} className="flex justify-between py-2"><span>Statement #{p.number} · through {p.period_end}<span className="block text-xs text-muted">{p.status === "paid" ? `Paid ${p.paid_at ? new Date(p.paid_at).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""}${p.method ? ` by ${p.method === "ach" ? "ACH" : p.method === "credit" ? "supply credit" : p.method}` : ""}${p.reference ? ` (${p.reference})` : ""}` : "Being paid"}</span></span><span className="font-semibold tabular-nums">{fmt(p.amount_cents)}</span></li>)}</ul>
          )}
        </section>
      </main>
    </StaffShell>
  );
}
