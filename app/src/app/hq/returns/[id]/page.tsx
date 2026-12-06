/* eslint-disable @next/next/no-img-element -- salon photos from private storage */
import Link from "next/link";
import { notFound } from "next/navigation";
import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";
import { hasRole } from "@/lib/hq/roles";
import { fmt } from "@/lib/hairvana/catalog";
import { reasonLabel } from "@/lib/hairvana/delivery";
import { labelsReady } from "@/lib/hairvana/easypost";
import { createAdminClient } from "@/lib/supabase/admin";
import ReturnActions from "./ReturnActions";

export const metadata = { title: "Return" };
export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { requested: "New", approved: "Approved", rejected: "Rejected", received: "Received", closed: "Closed" };

export default async function HqReturn({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireHq(["orders", "warehouse", "finance"]);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = createAdminClient();
  const { data: r } = await db.from("hv_returns").select("*,businesses(id,name),hv_orders(id,number,credit_cents),hv_return_lines(id,qty,outcome,hv_order_lines(sku,name,unit_cents,qty,taxable))").eq("id", id).maybeSingle();
  if (!r) notFound();
  const photo = r.photo_path ? (await db.storage.from("hairvana-private").createSignedUrl(r.photo_path, 3600)).data?.signedUrl : null;
  const o = r.hv_orders as unknown as { id: string; number: number };
  const b = r.businesses as unknown as { id: string; name: string } | null;
  const lines = (r.hv_return_lines as unknown as { id: string; qty: number; outcome: string | null; hv_order_lines: { sku: string; name: string; unit_cents: number; qty: number; taxable: boolean } }[]);
  const { data: acct } = await db.from("hv_accounts").select("tax_rate_bp").eq("business_id", r.business_id).maybeSingle();
  // Suggested credit: what they paid for those items, tax included.
  const suggested = lines.reduce((a, l) => a + l.qty * l.hv_order_lines.unit_cents * (l.hv_order_lines.taxable ? 1 + ((acct?.tax_rate_bp as number) ?? 0) / 10000 : 1), 0);
  const canAct = hasRole(staff.roles, ["orders", "warehouse"]);
  return (
    <HqShell staff={staff} current="/hq/returns">
      <main className="mx-auto grid max-w-5xl gap-5 px-4 py-6 lg:grid-cols-[1fr_20rem]">
        <div className="min-w-0 space-y-4">
          <nav><Link href="/hq/returns" className="text-sm font-semibold underline">Returns</Link></nav>
          <header>
            <h1 className="text-2xl font-semibold">Return #{r.number}</h1>
            <p className="text-sm text-muted">{b?.name} · <Link className="underline" href={`/hq/orders/${o.id}`}>order #{o.number}</Link> · {reasonLabel(r.reason)} · <strong className="text-foreground">{STATUS[r.status]}</strong></p>
            <p className="text-xs text-muted">Reported {new Date(r.created_at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} by {r.requested_by}{r.requested_email ? ` (${r.requested_email})` : ""}</p>
          </header>
          {r.salon_note && <p className="rounded-xl border border-line bg-surface p-3 text-sm"><strong>Salon says:</strong> {r.salon_note}</p>}
          {photo && <a href={photo} target="_blank" rel="noreferrer"><img src={photo} alt="Photo from the salon" className="max-h-72 rounded-xl border border-line" /></a>}
          <ul className="divide-y divide-line rounded-2xl border border-line bg-surface text-sm">
            {lines.map((l) => <li key={l.id} className="flex items-center gap-3 p-3"><span className="w-10 font-semibold tabular-nums">{l.qty} ×</span><span className="flex-1">{l.hv_order_lines.name}<span className="block font-mono text-xs text-muted">{l.hv_order_lines.sku} · {fmt(l.hv_order_lines.unit_cents)} each</span></span>{l.outcome && <span className="text-xs text-muted">{l.outcome === "restock" ? "Back in stock" : l.outcome === "write_off" ? "Written off" : "Sent to vendor"}</span>}</li>)}
          </ul>
          {(r.hq_note || r.credit_cents > 0 || r.return_tracking) && (
            <section className="space-y-1 rounded-2xl border border-line bg-surface p-3 text-sm">
              {r.credit_cents > 0 && <p>{r.status === "approved" ? "Credit when it comes back" : "Credit issued"}: <strong>{fmt(r.credit_cents)}</strong></p>}
              {r.return_tracking && <p>Return tracking: <strong>{r.return_tracking}</strong>{r.return_label_url ? <> · <a className="underline" href={r.return_label_url} target="_blank" rel="noreferrer">label</a></> : null}</p>}
              {r.hq_note && <p className="text-muted">Note to salon: {r.hq_note}</p>}
            </section>
          )}
        </div>
        <aside>
          {canAct && <ReturnActions id={r.id} status={r.status} sendBack={r.send_back} suggested={Math.round(suggested)} labels={labelsReady()} hasLabel={!!r.return_label_url} lines={lines.map((l) => ({ id: l.id, name: l.hv_order_lines.name, qty: l.qty }))} />}
        </aside>
      </main>
    </HqShell>
  );
}
