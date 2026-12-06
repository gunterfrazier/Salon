import Link from "next/link";
import { notFound } from "next/navigation";
import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";
import { fmt } from "@/lib/hairvana/catalog";
import { createAdminClient } from "@/lib/supabase/admin";
import PayStatement from "./PayStatement";

export const metadata = { title: "Statement" };
export const dynamic = "force-dynamic";

export default async function Statement({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireHq(["finance"]);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = createAdminClient();
  const { data: p } = await db.from("hv_payouts").select("*,businesses(id,name)").eq("id", id).maybeSingle();
  if (!p) notFound();
  const [{ data: sales }, { data: backs }] = await Promise.all([
    db.from("hv_orders").select("id,number,store_code,subtotal_cents,shipping_cents,tax_cents,wholesale_cents,freight_cents,label_cost_cents,share_cents,customer").eq("payout_id", id).order("number"),
    db.from("hv_orders").select("id,number,store_code,share_cents").eq("refund_payout_id", id).order("number"),
  ]);
  const b = p.businesses as unknown as { id: string; name: string } | null;
  return (
    <HqShell staff={staff} current="/hq/payouts">
      <main className="mx-auto max-w-4xl space-y-4 px-4 py-6">
        <nav><Link href="/hq/payouts" className="text-sm font-semibold underline">Payouts</Link></nav>
        <header>
          <h1 className="text-2xl font-semibold">Statement #{p.number} · {fmt(p.amount_cents)}</h1>
          <p className="text-sm text-muted">{b ? <Link className="underline" href={`/hq/salons/${b.id}`}>{b.name}</Link> : null} · through {p.period_end} · <strong className="text-foreground">{p.status}</strong>{p.paid_at ? ` · paid by ${p.method}${p.reference ? ` (${p.reference})` : ""}` : ""}</p>
        </header>
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
          <table className="w-full min-w-[40rem] text-sm">
            <thead className="text-left text-xs text-muted"><tr className="border-b border-line"><th className="p-2.5 font-medium">Order</th><th className="p-2.5 text-right font-medium">Products</th><th className="p-2.5 text-right font-medium">Shipping</th><th className="p-2.5 text-right font-medium">Wholesale</th><th className="p-2.5 text-right font-medium">Freight</th><th className="p-2.5 text-right font-medium">Share</th></tr></thead>
            <tbody>
              {(sales ?? []).map((o) => <tr key={o.id} className="border-b border-line"><td className="p-2.5"><Link className="underline" href={`/hq/orders/${o.id}`}>#{o.number}</Link> <span className="text-xs text-muted">{o.store_code} · {(o.customer as { name?: string } | null)?.name}</span></td><td className="p-2.5 text-right tabular-nums">{fmt(o.subtotal_cents)}</td><td className="p-2.5 text-right tabular-nums">{fmt(o.shipping_cents)}</td><td className="p-2.5 text-right tabular-nums">−{fmt(o.wholesale_cents ?? 0)}</td><td className="p-2.5 text-right tabular-nums">−{fmt(o.freight_cents ?? o.label_cost_cents ?? 0)}</td><td className="p-2.5 text-right font-semibold tabular-nums">{fmt(o.share_cents ?? 0)}</td></tr>)}
              {(backs ?? []).map((o) => <tr key={o.id} className="border-b border-line"><td className="p-2.5" colSpan={5}><Link className="underline" href={`/hq/orders/${o.id}`}>#{o.number}</Link> refunded after it was paid out</td><td className="p-2.5 text-right font-semibold tabular-nums">−{fmt(o.share_cents ?? 0)}</td></tr>)}
            </tbody>
            <tfoot><tr className="font-semibold"><td colSpan={5} className="p-2.5 text-right">Total</td><td className="p-2.5 text-right tabular-nums">{fmt(p.amount_cents)}</td></tr></tfoot>
          </table>
        </div>
        {p.status === "open" && <PayStatement id={p.id} negative={p.amount_cents < 0} />}
      </main>
    </HqShell>
  );
}
