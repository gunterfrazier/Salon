import { notFound } from "next/navigation";
import { vendorTokenHash } from "@/lib/hairvana/order-flow";
import { createAdminClient } from "@/lib/supabase/admin";
import VendorShipForm from "./VendorShipForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Hairvana drop-ship order", robots: { index: false, follow: false } };

/** A vendor's no-login page for one drop-ship order: what to send, where, and a box for tracking. */
export default async function VendorShipment({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[0-9a-f]{64}$/.test(token)) notFound();
  const db = createAdminClient();
  const { data: s } = await db.from("hv_vendor_shipments").select("id,order_id,status,carrier,tracking,due_by,shipped_at,vendor_id,hv_vendors(name),hv_orders(number,ship_to,status,businesses(name))").eq("token_hash", vendorTokenHash(token)).maybeSingle();
  if (!s) notFound();
  const o = s.hv_orders as unknown as { number: number; ship_to: Record<string, string> | null; status: string; businesses: { name: string } | null };
  const { data: lines } = await db.from("hv_order_lines").select("sku,name,size_label,qty,upc,hv_variants(hv_products(fulfilled_by,hv_brands(vendor_id)))").eq("order_id", s.order_id);
  const mine = (lines ?? []).filter((l) => {
    const p = (l.hv_variants as unknown as { hv_products: { fulfilled_by: string; hv_brands: { vendor_id: string | null } | null } | null } | null)?.hv_products;
    return p?.fulfilled_by === "vendor" && p.hv_brands?.vendor_id === s.vendor_id;
  });
  const to = o.ship_to;
  const vendor = (s.hv_vendors as unknown as { name: string } | null)?.name ?? "";
  return (
    <main className="mx-auto max-w-lg space-y-5 px-4 py-8">
      <header>
        <p className="text-sm text-muted">Hairvana · for {vendor}</p>
        <h1 className="text-2xl font-semibold">Drop-ship order #{o.number}</h1>
        {s.due_by && s.status === "sent" && <p className="text-sm text-muted">Please ship by {new Date(`${s.due_by}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })}.</p>}
      </header>
      {s.status === "cancelled" ? (
        <p className="rounded-2xl border border-line bg-surface p-4">This order was cancelled. Please don&apos;t ship it.</p>
      ) : (
        <>
          <section className="rounded-2xl border border-line bg-surface p-4">
            <h2 className="font-semibold">Send these items</h2>
            <ul className="mt-2 divide-y divide-line text-sm">
              {mine.map((l) => <li key={l.sku} className="flex gap-3 py-2"><span className="w-10 font-semibold tabular-nums">{l.qty} ×</span><span className="flex-1">{l.name}{l.size_label ? `, ${l.size_label}` : ""}<span className="block text-xs text-muted">{l.sku}{l.upc ? ` · UPC ${l.upc}` : ""}</span></span></li>)}
            </ul>
          </section>
          <section className="rounded-2xl border border-line bg-surface p-4 text-sm">
            <h2 className="font-semibold">Ship to</h2>
            {to ? <address className="mt-1 not-italic">{to.name || o.businesses?.name}<br />{to.line1}{to.line2 ? <><br />{to.line2}</> : null}<br />{to.city}, {to.state} {to.postal_code}</address> : <p className="mt-1 text-muted">No address on file. Please contact Hairvana.</p>}
            <p className="mt-2 text-xs text-muted">Please include a packing slip that says Hairvana order #{o.number}, with no prices.</p>
          </section>
          <VendorShipForm token={token} shipped={s.status === "shipped"} carrier={s.carrier} tracking={s.tracking} />
        </>
      )}
    </main>
  );
}
