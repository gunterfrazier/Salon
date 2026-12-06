import Link from "next/link";
import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";
import { hasRole } from "@/lib/hq/roles";
import { fmt } from "@/lib/hairvana/catalog";
import { lotsBy, onOrderBy, reservedBy } from "@/lib/hairvana/stock";
import { poSuggestions, stockSummary } from "@/lib/hairvana/warehouse";
import { createAdminClient } from "@/lib/supabase/admin";
import WarehouseNav from "../WarehouseNav";
import NewPo from "./NewPo";

export const metadata = { title: "Purchase orders" };
export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { draft: "Draft", sent: "Sent", partial: "Partly received", received: "Received", cancelled: "Cancelled" };

export default async function HqPos() {
  const staff = await requireHq(["warehouse", "catalog", "finance"]);
  const db = createAdminClient();
  const [{ data: pos }, { data: vendors }, { data: vs }, reserved, onOrder, lots] = await Promise.all([
    db.from("hv_pos").select("id,number,status,expected_on,created_at,hv_vendors(name),hv_po_lines(qty,cost_cents,received_qty)").order("created_at", { ascending: false }).limit(200),
    db.from("hv_vendors").select("id,name").eq("active", true).order("name"),
    db.from("hv_variants").select("id,sku,size_label,reorder_point,reorder_qty,cost_cents,hv_products(name,hv_brands(vendor_id))").eq("active", true).not("reorder_point", "is", null),
    reservedBy(db), onOrderBy(db), lotsBy(db),
  ]);
  const today = new Date().toISOString().slice(0, 10);
  type Vr = { id: string; sku: string; size_label: string; reorder_point: number | null; reorder_qty: number | null; cost_cents: number | null; hv_products: { name: string; hv_brands: { vendor_id: string | null } | null } | null };
  const list = (vs ?? []) as unknown as Vr[];
  const sugg = poSuggestions(list.map((v) => ({ id: v.id, vendorId: v.hv_products?.hv_brands?.vendor_id ?? null, available: stockSummary(lots.get(v.id) ?? [], reserved.get(v.id) ?? 0, today).available, onOrder: onOrder.get(v.id) ?? 0, reorderPoint: v.reorder_point, reorderQty: v.reorder_qty, cost: v.cost_cents })));
  const byId = new Map(list.map((v) => [v.id, v]));
  const vname = new Map((vendors ?? []).map((v) => [v.id as string, v.name as string]));
  const canEdit = hasRole(staff.roles, ["warehouse", "catalog"]);
  return (
    <HqShell staff={staff} current="/hq/warehouse">
      <main className="mx-auto max-w-5xl space-y-4 px-4 py-6">
        <h1 className="text-2xl font-semibold">Purchase orders</h1>
        <WarehouseNav current="/hq/warehouse/pos" />
        {sugg.size > 0 && (
          <section className="space-y-2">
            <h2 className="font-semibold">Suggested orders</h2>
            <p className="text-sm text-muted">Sizes at or under their reorder point, counting stock already on order. The suggestion orders the usual amount, or enough to get back above the reorder point.</p>
            {[...sugg.entries()].map(([vendorId, lines]) => (
              <div key={vendorId} className="space-y-2 rounded-2xl border border-line bg-surface p-3 text-sm">
                <div className="flex items-center justify-between gap-2"><strong>{vname.get(vendorId) ?? "Vendor"}</strong>{canEdit && <NewPo vendorId={vendorId} lines={lines} label="Start this order" />}</div>
                <ul>{lines.map((l) => { const v = byId.get(l.variantId); return <li key={l.variantId} className="flex justify-between gap-2"><span>{v?.hv_products?.name} {v?.size_label} <span className="font-mono text-xs text-muted">{v?.sku}</span></span><span className="tabular-nums">{l.qty} × {fmt(l.cost)}</span></li>; })}</ul>
              </div>
            ))}
          </section>
        )}
        {canEdit && (vendors ?? []).length > 0 && <NewPo vendors={(vendors ?? []).map((v) => ({ id: v.id as string, name: v.name as string }))} label="New purchase order" />}
        <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
          {(pos ?? []).map((p) => {
            const lines = p.hv_po_lines as { qty: number; cost_cents: number; received_qty: number }[];
            return (
              <li key={p.id}><Link href={`/hq/warehouse/pos/${p.id}`} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm hover:bg-background">
                <span><span className="font-semibold">PO #{p.number} · {(p.hv_vendors as unknown as { name: string } | null)?.name}</span><span className="block text-xs text-muted">{new Date(p.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}{p.expected_on ? ` · expected ${p.expected_on}` : ""} · {lines.reduce((a, l) => a + l.received_qty, 0)} of {lines.reduce((a, l) => a + l.qty, 0)} units in</span></span>
                <span className="text-right"><span className="block font-semibold tabular-nums">{fmt(lines.reduce((a, l) => a + l.qty * l.cost_cents, 0))}</span><span className="text-xs text-muted">{STATUS[p.status]}</span></span>
              </Link></li>
            );
          })}
          {!(pos ?? []).length && <li className="p-3 text-sm text-muted">No purchase orders yet.</li>}
        </ul>
      </main>
    </HqShell>
  );
}
