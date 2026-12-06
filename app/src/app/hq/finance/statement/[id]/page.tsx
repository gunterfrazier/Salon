import Link from "next/link";
import { notFound } from "next/navigation";
import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";
import { fmt } from "@/lib/hairvana/catalog";
import { aging, BUCKETS, bucketOf, open } from "@/lib/hairvana/finance";
import { openInvoices } from "@/lib/hairvana/finance-server";
import { creditBalance } from "@/lib/hairvana/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIn } from "@/lib/time/zone";
import StatementActions from "./StatementActions";

export const metadata = { title: "Statement" };
export const dynamic = "force-dynamic";
const ZONE = process.env.HQ_TIMEZONE ?? "America/Chicago";

/** One salon's account: open invoices, aging, payments, and recording a payment. Prints as a statement. */
export default async function Statement({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireHq(["finance"]);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = createAdminClient();
  const today = todayIn(ZONE);
  const [{ data: b }, inv, { data: pays }, { data: acct }, credit] = await Promise.all([
    db.from("businesses").select("id,name,street,city,state,zip").eq("id", id).maybeSingle(),
    openInvoices(db, id),
    db.from("hv_payments").select("id,number,amount_cents,method,reference,received_on,hv_payment_applications(cents,hv_orders(number))").eq("business_id", id).order("received_on", { ascending: false }).limit(20),
    db.from("hv_accounts").select("terms,statement_email,last_statement_at,credit_limit_cents,on_hold").eq("business_id", id).maybeSingle(),
    creditBalance(db, id),
  ]);
  if (!b) notFound();
  const a = aging(inv, today);
  const total = a.reduce((x, y) => x + y, 0);
  return (
    <HqShell staff={staff} current="/hq/finance">
      <main className="mx-auto max-w-4xl space-y-4 px-4 py-6 print:max-w-none print:p-0">
        <nav className="print:hidden"><Link href="/hq/finance" className="text-sm font-semibold underline">Finance</Link></nav>
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm text-muted">Hairvana · statement as of {today}</p>
            <h1 className="text-2xl font-semibold">{b.name}</h1>
            <p className="text-sm text-muted">{[b.street, b.city, b.state, b.zip].filter(Boolean).join(", ")}</p>
          </div>
          <div className="text-right text-sm"><p className="text-muted">Total due</p><p className="text-2xl font-semibold tabular-nums">{fmt(total)}</p><p className="text-xs text-muted">Terms: {acct?.terms === "none" || !acct ? "card" : acct.terms.replace("net", "Net ")}{credit ? ` · ${fmt(credit)} credit on account` : ""}</p></div>
        </header>
        <section className="grid grid-cols-5 gap-2 text-sm">{BUCKETS.map((l, i) => <div key={l} className="rounded-xl border border-line bg-surface p-2"><p className="text-xs text-muted">{l}</p><p className="font-semibold tabular-nums">{fmt(a[i])}</p></div>)}</section>
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted"><tr className="border-b border-line"><th className="p-2.5 font-medium">Order</th><th className="p-2.5 font-medium">Date</th><th className="p-2.5 font-medium">Due</th><th className="p-2.5 text-right font-medium">Amount</th><th className="p-2.5 text-right font-medium">Paid</th><th className="p-2.5 text-right font-medium">Open</th></tr></thead>
            <tbody>{inv.length ? inv.map((i) => <tr key={i.id} className="border-b border-line last:border-0"><td className="p-2.5"><Link className="underline print:no-underline" href={`/hq/orders/${i.id}`}>#{i.number}</Link></td><td className="p-2.5">{i.created_at.slice(0, 10)}</td><td className={`p-2.5 ${bucketOf(i.due_on, today) ? "font-semibold text-red-700 dark:text-red-300" : ""}`}>{i.due_on ?? "—"}</td><td className="p-2.5 text-right tabular-nums">{fmt(i.total)}</td><td className="p-2.5 text-right tabular-nums">{i.paid ? fmt(i.paid) : "—"}</td><td className="p-2.5 text-right font-semibold tabular-nums">{fmt(open(i))}</td></tr>) : <tr><td colSpan={6} className="p-3 text-muted">Nothing open.</td></tr>}</tbody>
          </table>
        </div>
        <section className="rounded-2xl border border-line bg-surface p-3 text-sm">
          <h2 className="font-semibold">Recent payments</h2>
          {!pays?.length ? <p className="text-muted">None recorded yet.</p> : <ul className="mt-1 divide-y divide-line">{pays.map((p) => <li key={p.id} className="flex justify-between py-1.5"><span>#{p.number} · {p.received_on} · {p.method.toUpperCase()}{p.reference ? ` ${p.reference}` : ""}<span className="block text-xs text-muted">{(p.hv_payment_applications as unknown as { cents: number; hv_orders: { number: number } | null }[]).map((x) => `#${x.hv_orders?.number} ${fmt(x.cents)}`).join(", ") || "on account"}</span></span><span className="font-semibold tabular-nums">{fmt(p.amount_cents)}</span></li>)}</ul>}
        </section>
        <div className="print:hidden"><StatementActions businessId={id} statementEmail={acct?.statement_email ?? ""} lastSent={acct?.last_statement_at ?? null} today={today} /></div>
      </main>
    </HqShell>
  );
}
