import Link from "next/link";
import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";
import { fmt } from "@/lib/hairvana/catalog";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIn } from "@/lib/time/zone";
import FinanceNav from "../FinanceNav";
import RangeForm, { rangeFrom } from "../RangeForm";

export const metadata = { title: "Payments" };
export const dynamic = "force-dynamic";

export default async function Payments({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const staff = await requireHq(["finance"]);
  const { from, to } = rangeFrom(await searchParams, todayIn(process.env.HQ_TIMEZONE ?? "America/Chicago"));
  const { data } = await createAdminClient().from("hv_payments").select("id,number,amount_cents,method,reference,received_on,business_id,businesses(name)").gte("received_on", from).lte("received_on", to).order("received_on", { ascending: false }).limit(1000);
  const total = (data ?? []).reduce((a, p) => a + p.amount_cents, 0);
  return (
    <HqShell staff={staff} current="/hq/finance">
      <main className="mx-auto max-w-4xl space-y-4 px-4 py-6">
        <h1 className="text-2xl font-semibold">Payments received</h1>
        <FinanceNav current="/hq/finance/payments" />
        <RangeForm from={from} to={to}><a className="rounded-full border border-line px-4 py-2 font-semibold" href={`/hq/finance/download?kind=payments&from=${from}&to=${to}`}>Download CSV</a></RangeForm>
        <p className="text-sm text-muted">{data?.length ?? 0} payments · {fmt(total)}. Online card and bank payments are in Stripe; these are payments recorded on account.</p>
        <ul className="divide-y divide-line rounded-2xl border border-line bg-surface text-sm">
          {(data ?? []).map((p) => <li key={p.id} className="flex items-center gap-3 p-3"><span className="w-14 font-semibold">#{p.number}</span><span className="flex-1"><Link className="underline" href={`/hq/finance/statement/${p.business_id}`}>{(p.businesses as unknown as { name: string } | null)?.name}</Link><span className="block text-xs text-muted">{p.received_on} · {p.method.toUpperCase()}{p.reference ? ` ${p.reference}` : ""}</span></span><span className="font-semibold tabular-nums">{fmt(p.amount_cents)}</span></li>)}
          {!data?.length && <li className="p-3 text-muted">No payments in this range.</li>}
        </ul>
      </main>
    </HqShell>
  );
}
