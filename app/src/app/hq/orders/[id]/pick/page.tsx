import Link from "next/link";
import { notFound } from "next/navigation";
import { requireHq } from "@/lib/hq/auth";
import { lotsBy } from "@/lib/hairvana/stock";
import { pickPlan } from "@/lib/hairvana/warehouse";
import { createAdminClient } from "@/lib/supabase/admin";
import PrintNow from "./PrintNow";

export const metadata = { title: "Pick list" };
export const dynamic = "force-dynamic";

/** A printable pick list (by bin, oldest-expiring lot first) and a packing slip for the box. */
export default async function PickList({ params }: { params: Promise<{ id: string }> }) {
  await requireHq(["warehouse", "orders"]);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = createAdminClient();
  const { data: o } = await db.from("hv_orders").select("id,number,created_at,fulfillment,ship_to,salon_note,placed_by_name,channel,store_code,businesses(name),hv_order_lines(variant_id,sku,name,qty)").eq("id", id).maybeSingle();
  if (!o) notFound();
  const lines = (o.hv_order_lines as { variant_id: string | null; sku: string; name: string; qty: number }[]);
  const lots = await lotsBy(db, lines.map((l) => l.variant_id).filter(Boolean) as string[]);
  const plan = pickPlan(lines.filter((l) => l.variant_id).map((l) => ({ variantId: l.variant_id!, sku: l.sku, name: l.name, qty: l.qty })), [...lots.values()].flat());
  const to = o.ship_to as Record<string, string> | null;
  const salon = (o.businesses as unknown as { name: string } | null)?.name;
  return (
    <main className="mx-auto max-w-3xl space-y-8 p-6 text-sm">
      <div className="flex gap-3 print:hidden"><Link href={`/hq/orders/${id}`} className="font-semibold underline">Back to the order</Link><PrintNow /></div>
      <section className="space-y-2">
        <h1 className="text-xl font-semibold">Pick list · order #{o.number}</h1>
        <p className="text-muted">{salon} · {o.fulfillment === "pickup" ? "Pickup" : o.fulfillment === "delivery" ? "Local delivery" : "Ship"}</p>
        <table className="w-full border-collapse">
          <thead className="text-left"><tr className="border-b-2 border-foreground"><th className="py-1.5">✓</th><th className="py-1.5">Bin</th><th className="py-1.5">SKU</th><th className="py-1.5">Item</th><th className="py-1.5">Lot</th><th className="py-1.5">Expires</th><th className="py-1.5 text-right">Qty</th></tr></thead>
          <tbody>{plan.map((p, i) => <tr key={i} className="border-b border-line"><td className="py-2">☐</td><td className="py-2 font-mono font-semibold">{p.bin || "—"}</td><td className="py-2 font-mono">{p.sku}</td><td className="py-2">{p.name}</td><td className="py-2">{p.lot || "—"}</td><td className="py-2">{p.expires ?? "—"}</td><td className="py-2 text-right text-base font-semibold">{p.qty}</td></tr>)}</tbody>
        </table>
        {(plan.short ?? []).length > 0 && <p className="font-semibold text-red-700">Not enough stock: {(plan.short ?? []).map((s) => `${s.sku} short ${s.qty}`).join(", ")}.</p>}
      </section>
      <section className="space-y-2 break-before-page border-t-2 border-dashed border-line pt-6">
        {o.channel === "store" ? <>
          <h2 className="text-xl font-semibold">{salon} · packing slip</h2>
          <p>Order {o.store_code} · {new Date(o.created_at).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}</p>
          {to ? <p><strong>{to.name}</strong><br />{[to.line1, to.line2, `${to.city}, ${to.state} ${to.postal_code}`].filter(Boolean).join(", ")}</p> : null}
          <table className="w-full border-collapse"><thead className="text-left"><tr className="border-b border-foreground"><th className="py-1">Item</th><th className="py-1 text-right">Qty</th></tr></thead><tbody>{lines.map((l) => <tr key={l.sku} className="border-b border-line"><td className="py-1.5">{l.name}</td><td className="py-1.5 text-right">{l.qty}</td></tr>)}</tbody></table>
          <p>Thank you for shopping with {salon}! Questions about your order? Contact {salon}.</p>
          <p className="text-muted">Shipped by Hairvana.</p>
        </> : <>
          <h2 className="text-xl font-semibold">Hairvana · packing slip</h2>
          <p>Order #{o.number} · {new Date(o.created_at).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}</p>
          <p><strong>{salon}</strong>{to ? <><br />{[to.name, to.line1, to.line2, `${to.city}, ${to.state} ${to.postal_code}`].filter(Boolean).join(", ")}</> : null}</p>
          <table className="w-full border-collapse"><thead className="text-left"><tr className="border-b border-foreground"><th className="py-1">Item</th><th className="py-1">SKU</th><th className="py-1 text-right">Qty</th></tr></thead><tbody>{lines.map((l) => <tr key={l.sku} className="border-b border-line"><td className="py-1.5">{l.name}</td><td className="py-1.5 font-mono">{l.sku}</td><td className="py-1.5 text-right">{l.qty}</td></tr>)}</tbody></table>
          {o.salon_note && <p>Note: {o.salon_note}</p>}
          <p className="text-muted">Something missing or damaged? Tell us from Supplies → Orders in Chairvana within 7 days.</p>
        </>}
      </section>
    </main>
  );
}
