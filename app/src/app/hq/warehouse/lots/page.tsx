import Link from "next/link";
import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";
import { hasRole } from "@/lib/hq/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import WarehouseNav from "../WarehouseNav";
import LotNotice from "./LotNotice";

export const metadata = { title: "Lot lookup" };
export const dynamic = "force-dynamic";

/** Every salon that received a lot, for recalls and product notices. */
export default async function HqLots({ searchParams }: { searchParams: Promise<{ lot?: string }> }) {
  const staff = await requireHq(["warehouse", "orders", "catalog"]);
  const { lot } = await searchParams;
  const db = createAdminClient();
  const code = (lot ?? "").trim();
  let lots: { id: string; on_hand: number; expires_on: string | null; bin: string; hv_variants: { sku: string; size_label: string; hv_products: { name: string } | null } | null }[] = [];
  let shipped: { qty: number; at: string; order: { id: string; number: number; businesses: { id: string; name: string } | null } | null }[] = [];
  if (code) {
    lots = ((await db.from("hv_lots").select("id,on_hand,expires_on,bin,hv_variants(sku,size_label,hv_products(name))").eq("lot", code)).data ?? []) as unknown as typeof lots;
    if (lots.length) {
      const { data } = await db.from("hv_stock_moves").select("change,at,hv_orders(id,number,businesses(id,name))").in("lot_id", lots.map((l) => l.id)).eq("reason", "ship").order("at", { ascending: false });
      shipped = (data ?? []).map((m) => ({ qty: -(m.change as number), at: m.at as string, order: m.hv_orders as unknown as (typeof shipped)[number]["order"] }));
    }
  }
  const salons = new Set(shipped.map((s) => s.order?.businesses?.id).filter(Boolean));
  return (
    <HqShell staff={staff} current="/hq/warehouse">
      <main className="mx-auto max-w-4xl space-y-4 px-4 py-6">
        <h1 className="text-2xl font-semibold">Lot lookup</h1>
        <WarehouseNav current="/hq/warehouse/lots" />
        <form action="/hq/warehouse/lots" className="flex gap-2"><input name="lot" defaultValue={code} placeholder="Lot number from the box" aria-label="Lot number" className="flex-1 rounded-xl border border-line bg-surface px-3 py-2" /><button className="rounded-full border border-line px-4 py-2 text-sm font-semibold">Look up</button></form>
        {code && !lots.length && <p className="rounded-2xl border border-line bg-surface p-4 text-sm text-muted">No stock has lot {code}.</p>}
        {lots.length > 0 && (
          <>
            <section className="space-y-1 rounded-2xl border border-line bg-surface p-4 text-sm">
              <h2 className="font-semibold">In the warehouse</h2>
              {lots.map((l) => <p key={l.id}>{l.hv_variants?.hv_products?.name} {l.hv_variants?.size_label} <span className="font-mono text-xs text-muted">{l.hv_variants?.sku}</span> · {l.on_hand} on hand{l.bin ? ` in ${l.bin}` : ""}{l.expires_on ? ` · expires ${l.expires_on}` : ""}</p>)}
            </section>
            <section className="space-y-2">
              <h2 className="font-semibold">Shipped to {salons.size} salon{salons.size === 1 ? "" : "s"}</h2>
              <ul className="divide-y divide-line rounded-2xl border border-line bg-surface text-sm">
                {shipped.map((s, i) => <li key={i} className="flex justify-between gap-2 p-3"><span>{s.order?.businesses ? <Link className="underline" href={`/hq/salons/${s.order.businesses.id}`}>{s.order.businesses.name}</Link> : "Salon"} · <Link className="underline" href={`/hq/orders/${s.order?.id}`}>order #{s.order?.number}</Link><span className="block text-xs text-muted">{new Date(s.at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</span></span><span className="tabular-nums">{s.qty}</span></li>)}
                {!shipped.length && <li className="p-3 text-muted">None shipped yet.</li>}
              </ul>
            </section>
            {salons.size > 0 && hasRole(staff.roles, ["warehouse", "orders"]) && <LotNotice lot={code} />}
          </>
        )}
      </main>
    </HqShell>
  );
}
