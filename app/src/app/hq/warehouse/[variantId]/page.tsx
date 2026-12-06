import Link from "next/link";
import { notFound } from "next/navigation";
import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";
import { hasRole } from "@/lib/hq/roles";
import { lotsBy, onOrderBy, reservedBy } from "@/lib/hairvana/stock";
import { fefo, stockSummary } from "@/lib/hairvana/warehouse";
import { createAdminClient } from "@/lib/supabase/admin";
import StockEditor from "./StockEditor";

export const metadata = { title: "Stock" };
export const dynamic = "force-dynamic";

const REASON: Record<string, string> = { receive: "Received", ship: "Shipped", adjust: "Adjusted", count: "Counted", return: "Returned", damage: "Damaged" };

export default async function HqStock({ params }: { params: Promise<{ variantId: string }> }) {
  const staff = await requireHq(["warehouse", "orders", "catalog", "finance"]);
  const { variantId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(variantId)) notFound();
  const db = createAdminClient();
  const { data: v } = await db.from("hv_variants").select("id,sku,size_label,color_label,default_bin,reorder_point,reorder_qty,product_id,hv_products(name,hv_brands(name))").eq("id", variantId).maybeSingle();
  if (!v) notFound();
  const [lots, reserved, onOrder, { data: moves }, { data: allLots }] = await Promise.all([
    lotsBy(db, [variantId]), reservedBy(db), onOrderBy(db),
    db.from("hv_stock_moves").select("change,reason,note,by_name,at,order_id,po_id,hv_lots(lot),hv_orders(number),hv_pos(number)").eq("variant_id", variantId).order("at", { ascending: false }).limit(50),
    db.from("hv_lots").select("id,variant_id,lot,expires_on,bin,on_hand,received_at").eq("variant_id", variantId).order("received_at", { ascending: false }).limit(50),
  ]);
  const today = new Date().toISOString().slice(0, 10);
  const s = stockSummary(lots.get(variantId) ?? [], reserved.get(variantId) ?? 0, today);
  const p = v.hv_products as unknown as { name: string; hv_brands: { name: string } | null } | null;
  return (
    <HqShell staff={staff} current="/hq/warehouse">
      <main className="mx-auto max-w-5xl space-y-4 px-4 py-6">
        <nav className="flex gap-4 text-sm"><Link href="/hq/warehouse" className="font-semibold underline">Warehouse</Link><Link href={`/hq/catalog/${v.product_id}`} className="underline">Product in catalog</Link></nav>
        <header><h1 className="text-2xl font-semibold">{p?.name}</h1><p className="text-sm text-muted">{p?.hv_brands?.name} · <span className="font-mono">{v.sku}</span>{v.size_label ? ` · ${v.size_label}` : ""}{v.color_label ? ` · ${v.color_label}` : ""}</p></header>
        <section className="grid gap-3 sm:grid-cols-4">
          {[["On hand", s.onHand], ["Held for orders", s.reserved], ["Available", s.available], ["On order", onOrder.get(variantId) ?? 0]].map(([l, n]) => <div key={l} className="rounded-2xl border border-line bg-surface p-4"><p className="text-sm text-muted">{l}</p><p className={`mt-1 text-2xl font-semibold tabular-nums ${l === "Available" && Number(n) < 0 ? "text-red-700 dark:text-red-300" : ""}`}>{n}</p></div>)}
        </section>
        <StockEditor variantId={variantId} canEdit={hasRole(staff.roles, ["warehouse"])} today={today}
          reorder={{ point: v.reorder_point === null ? "" : String(v.reorder_point), qty: v.reorder_qty === null ? "" : String(v.reorder_qty), bin: v.default_bin ?? "" }}
          lots={(allLots ?? []).filter((l) => l.on_hand > 0).sort(fefo).map((l) => ({ id: l.id, lot: l.lot, expires: l.expires_on ?? "", bin: l.bin, qty: String(l.on_hand) }))} />
        <section className="space-y-2">
          <h2 className="font-semibold">Recent stock changes</h2>
          <ul className="divide-y divide-line rounded-2xl border border-line bg-surface text-sm">
            {(moves ?? []).map((m, i) => {
              const o = m.hv_orders as unknown as { number: number } | null, po = m.hv_pos as unknown as { number: number } | null, lt = m.hv_lots as unknown as { lot: string } | null;
              return <li key={i} className="flex flex-wrap justify-between gap-2 p-3"><span>{REASON[m.reason] ?? m.reason}{o ? <> · <Link className="underline" href={`/hq/orders/${m.order_id}`}>order #{o.number}</Link></> : null}{po ? <> · <Link className="underline" href={`/hq/warehouse/pos/${m.po_id}`}>PO #{po.number}</Link></> : null}{lt?.lot ? ` · lot ${lt.lot}` : ""}<span className="block text-xs text-muted">{new Date(m.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}{m.by_name ? ` · ${m.by_name}` : ""}{m.note ? ` · ${m.note}` : ""}</span></span><span className={`font-semibold tabular-nums ${m.change < 0 ? "" : "text-emerald-700 dark:text-emerald-300"}`}>{m.change > 0 ? "+" : ""}{m.change}</span></li>;
            })}
            {!(moves ?? []).length && <li className="p-3 text-muted">No changes yet.</li>}
          </ul>
        </section>
      </main>
    </HqShell>
  );
}
