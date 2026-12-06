import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";
import { fmt } from "@/lib/hairvana/catalog";
import { taxReport } from "@/lib/hairvana/finance";
import { taxRows } from "@/lib/hairvana/finance-data";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIn } from "@/lib/time/zone";
import FinanceNav from "../FinanceNav";
import RangeForm, { rangeFrom } from "../RangeForm";

export const metadata = { title: "Sales tax" };
export const dynamic = "force-dynamic";

/** Sales tax collected by state and month, for filing. */
export default async function SalesTax({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const staff = await requireHq(["finance"]);
  const { from, to } = rangeFrom(await searchParams, todayIn(process.env.HQ_TIMEZONE ?? "America/Chicago"));
  const rows = taxReport(await taxRows(createAdminClient(), from, to));
  const sum = (k: "taxable" | "exempt" | "tax") => rows.reduce((a, r) => a + r[k], 0);
  return (
    <HqShell staff={staff} current="/hq/finance">
      <main className="mx-auto max-w-4xl space-y-4 px-4 py-6">
        <h1 className="text-2xl font-semibold">Sales tax</h1>
        <FinanceNav current="/hq/finance/tax" />
        <RangeForm from={from} to={to}><a className="rounded-full border border-line px-4 py-2 font-semibold" href={`/hq/finance/download?kind=tax&from=${from}&to=${to}`}>Download CSV</a></RangeForm>
        <p className="text-sm text-muted">Supply orders and store sales, by the state they shipped to (or the salon&apos;s state for pickup and local delivery). Cancelled and refunded orders are left out. Product sales only; shipping is shown separately in QuickBooks exports.</p>
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted"><tr className="border-b border-line"><th className="p-2.5 font-medium">Month</th><th className="p-2.5 font-medium">State</th><th className="p-2.5 text-right font-medium">Orders</th><th className="p-2.5 text-right font-medium">Sales with tax</th><th className="p-2.5 text-right font-medium">Sales without tax</th><th className="p-2.5 text-right font-medium">Tax collected</th></tr></thead>
            <tbody>{rows.map((r) => <tr key={`${r.month}${r.state}`} className="border-b border-line"><td className="p-2.5">{r.month}</td><td className="p-2.5">{r.state}</td><td className="p-2.5 text-right tabular-nums">{r.orders}</td><td className="p-2.5 text-right tabular-nums">{fmt(r.taxable)}</td><td className="p-2.5 text-right tabular-nums">{fmt(r.exempt)}</td><td className="p-2.5 text-right font-semibold tabular-nums">{fmt(r.tax)}</td></tr>)}
              {!rows.length && <tr><td colSpan={6} className="p-3 text-muted">No sales in this range.</td></tr>}</tbody>
            {rows.length > 0 && <tfoot><tr className="font-semibold"><td colSpan={3} className="p-2.5 text-right">Total</td><td className="p-2.5 text-right tabular-nums">{fmt(sum("taxable"))}</td><td className="p-2.5 text-right tabular-nums">{fmt(sum("exempt"))}</td><td className="p-2.5 text-right tabular-nums">{fmt(sum("tax"))}</td></tr></tfoot>}
          </table>
        </div>
      </main>
    </HqShell>
  );
}
