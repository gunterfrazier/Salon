import Link from "next/link";
import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";
import { hasRole } from "@/lib/hq/roles";
import { fmt } from "@/lib/hairvana/catalog";
import { createAdminClient } from "@/lib/supabase/admin";
import MakeStatements from "./MakeStatements";

export const metadata = { title: "Salon payouts" };
export const dynamic = "force-dynamic";

/** What Hairvana owes salons for store sales: open statements to pay, and history. */
export default async function Payouts({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const staff = await requireHq(["finance"]);
  const sp = await searchParams;
  const paid = sp.show === "paid";
  const db = createAdminClient();
  const [{ data: list }, { data: waiting }] = await Promise.all([
    db.from("hv_payouts").select("id,number,status,amount_cents,period_end,method,paid_at,businesses(name)").eq("status", paid ? "paid" : "open").order("created_at", { ascending: !paid }).limit(300),
    db.from("hv_orders").select("subtotal_cents,shipping_cents,wholesale_cents,freight_cents,label_cost_cents").eq("channel", "store").eq("payment_status", "paid").is("payout_id", null).neq("status", "cancelled"),
  ]);
  const owedLater = (waiting ?? []).reduce((a, o) => a + o.subtotal_cents + o.shipping_cents - (o.wholesale_cents ?? 0) - (o.freight_cents ?? o.label_cost_cents ?? 0), 0);
  const openTotal = paid ? 0 : (list ?? []).reduce((a, p) => a + p.amount_cents, 0);
  return (
    <HqShell staff={staff} current="/hq/payouts">
      <main className="mx-auto max-w-4xl space-y-4 px-4 py-6">
        <header>
          <h1 className="text-2xl font-semibold">Salon payouts</h1>
          <p className="text-sm text-muted">Salons&apos; share of Hairvana products sold in their online stores, paid monthly, 30 days after delivery.</p>
        </header>
        <section className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-line bg-surface p-4"><p className="text-sm text-muted">Open statements to pay</p><p className="mt-1 text-xl font-semibold tabular-nums">{paid ? "—" : fmt(openTotal)}</p></div>
          <div className="rounded-2xl border border-line bg-surface p-4"><p className="text-sm text-muted">Not due yet (estimated)</p><p className="mt-1 text-xl font-semibold tabular-nums">{fmt(owedLater)}</p></div>
        </section>
        {hasRole(staff.roles, ["finance"]) && <MakeStatements />}
        <nav className="flex gap-2">{[["open", "To pay"], ["paid", "Paid"]].map(([k, l]) => <Link key={k} href={`/hq/payouts?show=${k}`} aria-current={(paid ? "paid" : "open") === k ? "page" : undefined} className={`rounded-full px-3 py-1.5 text-sm font-semibold ${(paid ? "paid" : "open") === k ? "bg-foreground text-background" : "border border-line"}`}>{l}</Link>)}</nav>
        {!list?.length ? <p className="rounded-2xl border border-line bg-surface p-4 text-sm text-muted">{paid ? "No paid statements yet." : "No open statements."}</p> : (
          <ul className="divide-y divide-line rounded-2xl border border-line bg-surface text-sm">
            {list.map((p) => <li key={p.id}><Link href={`/hq/payouts/${p.id}`} className="flex items-center gap-3 p-3 hover:bg-background"><span className="w-16 font-semibold">#{p.number}</span><span className="flex-1">{(p.businesses as unknown as { name: string } | null)?.name}<span className="block text-xs text-muted">through {p.period_end}{p.paid_at ? ` · paid ${new Date(p.paid_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })} (${p.method})` : ""}</span></span><span className="font-semibold tabular-nums">{fmt(p.amount_cents)}</span></Link></li>)}
          </ul>
        )}
      </main>
    </HqShell>
  );
}
