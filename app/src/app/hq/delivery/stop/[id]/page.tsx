import Link from "next/link";
import { notFound } from "next/navigation";
import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";
import { mapLink } from "@/lib/hairvana/runs";
import { createAdminClient } from "@/lib/supabase/admin";
import DeliverForm from "./DeliverForm";

export const metadata = { title: "Deliver" };
export const dynamic = "force-dynamic";

export default async function DeliverStop({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireHq(["driver", "orders", "warehouse"]);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = createAdminClient();
  const { data: o } = await db.from("hv_orders").select("id,number,status,fulfillment,ship_to,salon_note,businesses(name,phone,lat,lng),hv_order_lines(sku,name,qty)").eq("id", id).maybeSingle();
  if (!o || o.fulfillment !== "delivery") notFound();
  const b = o.businesses as unknown as { name: string; phone: string | null; lat: number | null; lng: number | null } | null;
  const to = o.ship_to as Record<string, string> | null;
  const map = mapLink(to, b?.lat ?? null, b?.lng ?? null);
  const lines = o.hv_order_lines as { sku: string; name: string; qty: number }[];
  return (
    <HqShell staff={staff} current="/hq/delivery">
      <main className="mx-auto max-w-lg space-y-4 px-4 py-6">
        <nav><Link href="/hq/delivery" className="text-sm font-semibold underline">Run</Link></nav>
        <header>
          <h1 className="text-2xl font-semibold">{b?.name}</h1>
          <p className="text-sm text-muted">Order #{o.number}{to ? ` · ${[to.line1, to.line2, to.city].filter(Boolean).join(", ")}` : ""}</p>
          <div className="mt-2 flex gap-2 text-sm">
            {map && <a href={map} target="_blank" rel="noreferrer" className="rounded-full border border-line px-3 py-1.5 font-semibold">Directions</a>}
            {b?.phone && <a href={`tel:${b.phone}`} className="rounded-full border border-line px-3 py-1.5 font-semibold">Call</a>}
          </div>
        </header>
        {o.salon_note && <p className="rounded-xl border border-line bg-surface p-3 text-sm"><strong>Salon note:</strong> {o.salon_note}</p>}
        <details className="rounded-2xl border border-line bg-surface p-3 text-sm">
          <summary className="cursor-pointer font-semibold">{lines.reduce((a, l) => a + l.qty, 0)} items</summary>
          <ul className="mt-2 space-y-1">{lines.map((l) => <li key={l.sku}>{l.qty} × {l.name}</li>)}</ul>
        </details>
        {o.status === "delivered" ? <p className="rounded-2xl border border-line bg-surface p-4 text-sm">Already delivered.</p> : ["processing", "shipped"].includes(o.status) ? <DeliverForm orderId={o.id} /> : <p className="rounded-2xl border border-line bg-surface p-4 text-sm">This order isn&apos;t packed yet.</p>}
      </main>
    </HqShell>
  );
}
