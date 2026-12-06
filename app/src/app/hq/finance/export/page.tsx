import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";
import { todayIn } from "@/lib/time/zone";
import FinanceNav from "../FinanceNav";
import RangeForm, { rangeFrom } from "../RangeForm";

export const metadata = { title: "QuickBooks export" };
export const dynamic = "force-dynamic";

export default async function QuickBooks({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const staff = await requireHq(["finance"]);
  const { from, to } = rangeFrom(await searchParams, todayIn(process.env.HQ_TIMEZONE ?? "America/Chicago"));
  const a = "flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-4 text-sm";
  return (
    <HqShell staff={staff} current="/hq/finance">
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-6">
        <h1 className="text-2xl font-semibold">QuickBooks export</h1>
        <FinanceNav current="/hq/finance/export" />
        <RangeForm from={from} to={to} />
        <a className={a} href={`/hq/finance/download?kind=invoices&from=${from}&to=${to}`}><span><strong>Invoices</strong><span className="block text-muted">Every supply order and store sale, one row per item, with shipping and sales tax lines. QuickBooks Online: Settings → Import data → Invoices.</span></span><span className="font-semibold underline">Download</span></a>
        <a className={a} href={`/hq/finance/download?kind=payments&from=${from}&to=${to}`}><span><strong>Payments on account</strong><span className="block text-muted">Checks, ACH and other payments recorded here, with the invoices they paid.</span></span><span className="font-semibold underline">Download</span></a>
        <p className="text-xs text-muted">Card and bank payments made online settle through Stripe; use Stripe&apos;s QuickBooks sync or payout report for those deposits. Customers are matched by salon name, so add each salon in QuickBooks with the same name first.</p>
      </main>
    </HqShell>
  );
}
