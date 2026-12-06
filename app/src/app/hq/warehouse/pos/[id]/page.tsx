import Link from "next/link";
import { notFound } from "next/navigation";
import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";
import { hasRole } from "@/lib/hq/roles";
import { dollars } from "@/lib/hairvana/catalog";
import { createAdminClient } from "@/lib/supabase/admin";
import PoEditor from "./PoEditor";

export const metadata = { title: "Purchase order" };
export const dynamic = "force-dynamic";

export default async function HqPo({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireHq(["warehouse", "catalog", "finance"]);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = createAdminClient();
  const { data: po } = await db.from("hv_pos").select("id,number,status,expected_on,note,sent_at,created_at,updated_at,hv_vendors(name,email,phone,lead_days),hv_po_lines(id,qty,cost_cents,received_qty,hv_variants(sku,size_label,default_bin,hv_products(name)))").eq("id", id).maybeSingle();
  if (!po) notFound();
  const v = po.hv_vendors as unknown as { name: string; email: string; phone: string; lead_days: number } | null;
  type Ln = { id: string; qty: number; cost_cents: number; received_qty: number; hv_variants: { sku: string; size_label: string; default_bin: string; hv_products: { name: string } | null } | null };
  return (
    <HqShell staff={staff} current="/hq/warehouse">
      <main className="mx-auto max-w-5xl space-y-4 px-4 py-6 print:max-w-none print:p-0">
        <nav className="print:hidden"><Link href="/hq/warehouse/pos" className="text-sm font-semibold underline">Purchase orders</Link></nav>
        <header>
          <p className="text-sm text-muted">Hairvana</p>
          <h1 className="text-2xl font-semibold">Purchase order #{po.number}</h1>
          <p className="text-sm text-muted">{v?.name}{v?.email ? ` · ${v.email}` : ""}{v?.phone ? ` · ${v.phone}` : ""}{v?.lead_days ? ` · usually ${v.lead_days} days` : ""}</p>
        </header>
        <PoEditor key={po.updated_at} id={po.id} status={po.status} canEdit={hasRole(staff.roles, ["warehouse", "catalog"])} canReceive={hasRole(staff.roles, ["warehouse"])} expected={po.expected_on ?? ""} note={po.note}
          lines={((po.hv_po_lines ?? []) as unknown as Ln[]).map((l) => ({ id: l.id, sku: l.hv_variants?.sku ?? "", name: [l.hv_variants?.hv_products?.name, l.hv_variants?.size_label].filter(Boolean).join(" "), qty: String(l.qty), cost: dollars(l.cost_cents), received: l.received_qty, bin: l.hv_variants?.default_bin ?? "" }))} />
      </main>
    </HqShell>
  );
}
