import Link from "next/link";
import When from "@/components/When";
import { StaffShell } from "@/components/StaffShell";
import { StaffPageHeader } from "@/components/StaffPageHeader";
import { requirePermission } from "@/lib/context";
import { loadReportRows } from "@/lib/data/reports";
import { money } from "@/lib/format";
import { todayIn } from "@/lib/time/zone";
import { parseRange, reportStaff } from "../range";
import ReportsNav from "../ReportsNav";

export const metadata = { title: "Report transactions" };

export default async function ReportTransactions({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; staff?: string; type?: string }> }) {
  const ctx = await requirePermission("reports.view");
  const sp = await searchParams;
  const range = parseRange(sp, todayIn(ctx.business.timezone));
  const member = sp.staff ? (await reportStaff(ctx.supabase, ctx.business.id)).find(({ id }) => id === sp.staff) : undefined;
  const type = sp.type === "services" ? "services" : "payments";
  const params = new URLSearchParams({ from: range.from, to: range.to, range: "custom" });
  if (sp.staff) params.set("staff", sp.staff);
  const records = sp.staff && !member ? null : await loadReportRows(ctx.supabase, ctx.business, range.from, range.to, member?.id);
  const rows = type === "payments" ? (records?.payments ?? []).map((row, i) => ({
    key: i, time: row.at, client: row.clientName, label: row.kind.replaceAll("_", " "), status: row.status, cents: row.cents,
  })) : (records?.appts ?? []).filter((row) => row.status === "completed").map((row) => ({
    key: row.id, time: row.start, client: row.clientName, label: row.lines.map((line) => line.name).join(" + "),
    status: row.status, cents: row.lines.reduce((n, line) => n + line.cents, 0),
  }));
  return <StaffShell current="/app/reports">
    <ReportsNav current="/app/reports/transactions" />
    <main className="mx-auto max-w-5xl space-y-4 px-4 py-4">
      <StaffPageHeader title={type === "payments" ? "Payment records" : "Completed services"}
        description={[ctx.business.name, member?.name, `${range.from} to ${range.to}`].filter(Boolean).join(" · ")}
        actions={<Link className="staff-control" href={`/app/reports?${params}`}>Back to reports</Link>} />
      {!records && <p role="alert" className="text-sm">That stylist is unavailable for this salon.</p>}
      {records && <>
        <div className="flex flex-wrap gap-2">
          <Link className="staff-control" href={`/app/reports/transactions?${params}&type=${type === "payments" ? "services" : "payments"}`}>
            {type === "payments" ? "View completed services" : "View payments"}
          </Link>
          <a className="staff-control" href={`/app/reports/export?${params}&type=${type}`}>Download CSV</a>
        </div>
        <p className="text-sm text-muted">{rows.length ? `Showing ${Math.min(rows.length, 50)} of ${rows.length} records.` : "No records for these filters."}</p>
        {rows.length > 0 && <div className="overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="w-full min-w-[32rem] text-left text-sm">
            <thead><tr>{["When", "Client", "Record", "Status", "Amount"].map((s) => <th scope="col" key={s} className="p-3 last:text-right">{s}</th>)}</tr></thead>
            <tbody>{rows.slice(-50).reverse().map((row) => <tr key={row.key} className="border-t border-line capitalize">
              <td className="p-3"><When at={row.time} tz={ctx.business.timezone} as="datetime" /></td><td className="p-3">{row.client}</td>
              <td className="p-3">{row.label || "Service"}</td><td className="p-3">{row.status.replaceAll("_", " ")}</td>
              <td className="p-3 text-right tabular-nums">{money(row.cents)}</td>
            </tr>)}</tbody>
          </table>
        </div>}
      </>}
    </main>
  </StaffShell>;
}
