import Link from "next/link";
import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";
import { lotsBy, onOrderBy, reservedBy } from "@/lib/hairvana/stock";
import { stockSummary } from "@/lib/hairvana/warehouse";
import { createAdminClient } from "@/lib/supabase/admin";
import WarehouseNav from "./WarehouseNav";

export const metadata = { title: "Warehouse" };
export const dynamic = "force-dynamic";

type V = { id: string; sku: string; size_label: string; color_label: string; default_bin: string; reorder_point: number | null; active: boolean; hv_products: { name: string; hv_brands: { name: string } | null } | null };

export default async function HqWarehouse({ searchParams }: { searchParams: Promise<{ q?: string; show?: string }> }) {
  const staff = await requireHq(["warehouse", "orders", "catalog", "finance"]);
  const sp = await searchParams;
  const db = createAdminClient();
  const [{ data }, reserved, onOrder, lots] = await Promise.all([
    db.from("hv_variants").select("id,sku,size_label,color_label,default_bin,reorder_point,active,hv_products(name,hv_brands(name))").eq("active", true).order("sku").limit(3000),
    reservedBy(db), onOrderBy(db), lotsBy(db),
  ]);
  const today = new Date().toISOString().slice(0, 10);
  const words = (sp.q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const rows = ((data ?? []) as unknown as V[]).map((v) => ({ v, s: stockSummary(lots.get(v.id) ?? [], reserved.get(v.id) ?? 0, today), onOrder: onOrder.get(v.id) ?? 0 }))
    .filter(({ v, s, onOrder: oo }) => {
      if (words.length && !words.every((w) => `${v.sku} ${v.hv_products?.name} ${v.hv_products?.hv_brands?.name} ${v.default_bin}`.toLowerCase().includes(w))) return false;
      if (sp.show === "low") return v.reorder_point !== null && s.available + oo <= v.reorder_point;
      if (sp.show === "short") return s.available < 0;
      if (sp.show === "dated") return s.shortDated > 0 || s.expired > 0;
      return true;
    });
  const counts = { low: 0, short: 0, dated: 0 };
  for (const v of (data ?? []) as unknown as V[]) {
    const s = stockSummary(lots.get(v.id) ?? [], reserved.get(v.id) ?? 0, today);
    if (v.reorder_point !== null && s.available + (onOrder.get(v.id) ?? 0) <= v.reorder_point) counts.low++;
    if (s.available < 0) counts.short++;
    if (s.shortDated > 0 || s.expired > 0) counts.dated++;
  }
  const chip = (key: string, label: string, n?: number) => <Link href={`/hq/warehouse?show=${key}`} className={`rounded-full px-3 py-1.5 text-sm font-semibold ${(sp.show ?? "") === key ? "bg-foreground text-background" : "border border-line"}`}>{label}{n !== undefined ? ` (${n})` : ""}</Link>;
  return (
    <HqShell staff={staff} current="/hq/warehouse">
      <main className="mx-auto max-w-6xl space-y-4 px-4 py-6">
        <header><h1 className="text-2xl font-semibold">Warehouse</h1><p className="text-sm text-muted">Stock on the shelf by size, what&rsquo;s held for open orders, what&rsquo;s on order from vendors, and expiration dates.</p></header>
        <WarehouseNav current="/hq/warehouse" />
        <div className="flex flex-wrap items-center gap-2">
          {chip("", "Everything")}{chip("low", "At reorder point", counts.low)}{chip("short", "Oversold", counts.short)}{chip("dated", "Expiring or expired", counts.dated)}
          <form action="/hq/warehouse" className="ml-auto"><input type="hidden" name="show" value={sp.show ?? ""} /><input name="q" defaultValue={sp.q ?? ""} placeholder="SKU, product or bin" aria-label="Search stock" className="rounded-xl border border-line bg-surface px-3 py-1.5 text-sm" /></form>
        </div>
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
          <table className="w-full min-w-[46rem] text-sm">
            <thead className="text-left text-xs text-muted"><tr className="border-b border-line"><th className="p-2.5 font-medium">Size</th><th className="p-2.5 font-medium">Bin</th><th className="p-2.5 text-right font-medium">On hand</th><th className="p-2.5 text-right font-medium">Held</th><th className="p-2.5 text-right font-medium">Available</th><th className="p-2.5 text-right font-medium">On order</th><th className="p-2.5 text-right font-medium">Reorder at</th><th className="p-2.5 font-medium">Next expiry</th></tr></thead>
            <tbody>
              {rows.slice(0, 1000).map(({ v, s, onOrder: oo }) => (
                <tr key={v.id} className="border-b border-line last:border-0">
                  <td className="p-2.5"><Link href={`/hq/warehouse/${v.id}`} className="font-semibold underline">{v.hv_products?.name}</Link><span className="block text-xs text-muted">{v.hv_products?.hv_brands?.name} · <span className="font-mono">{v.sku}</span>{v.size_label ? ` · ${v.size_label}` : ""}{v.color_label ? ` · ${v.color_label}` : ""}</span></td>
                  <td className="p-2.5 font-mono text-xs">{v.default_bin || "—"}</td>
                  <td className="p-2.5 text-right tabular-nums">{s.onHand}</td>
                  <td className="p-2.5 text-right tabular-nums text-muted">{s.reserved || ""}</td>
                  <td className={`p-2.5 text-right font-semibold tabular-nums ${s.available < 0 ? "text-red-700 dark:text-red-300" : v.reorder_point !== null && s.available + oo <= v.reorder_point ? "text-amber-700 dark:text-amber-300" : ""}`}>{s.available}</td>
                  <td className="p-2.5 text-right tabular-nums text-muted">{oo || ""}</td>
                  <td className="p-2.5 text-right tabular-nums text-muted">{v.reorder_point ?? "—"}</td>
                  <td className={`p-2.5 text-xs ${s.expired ? "font-semibold text-red-700 dark:text-red-300" : s.shortDated ? "font-semibold text-amber-700 dark:text-amber-300" : "text-muted"}`}>{s.nextExpiry ?? "—"}{s.expired ? ` · ${s.expired} expired` : s.shortDated ? ` · ${s.shortDated} within 90 days` : ""}</td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={8} className="p-4 text-muted">Nothing matches.</td></tr>}
            </tbody>
          </table>
        </div>
      </main>
    </HqShell>
  );
}
