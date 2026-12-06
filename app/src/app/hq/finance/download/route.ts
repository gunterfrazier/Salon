import { NextResponse } from "next/server";
import { audit, hqActor } from "@/lib/hq/auth";
import { csv, qbInvoices, qbPayments, taxReport } from "@/lib/hairvana/finance";
import { qbOrders, qbPaymentRows, taxRows } from "@/lib/hairvana/finance-data";
import { createAdminClient } from "@/lib/supabase/admin";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const usd = (c: number) => (c / 100).toFixed(2);

/** CSV downloads for finance: QuickBooks invoices and payments, and the sales tax report. */
export async function GET(req: Request) {
  const me = await hqActor(["finance"]);
  if (!me) return new NextResponse("Not allowed", { status: 403 });
  const u = new URL(req.url);
  const kind = u.searchParams.get("kind");
  const from = u.searchParams.get("from") ?? "", to = u.searchParams.get("to") ?? "";
  if (!DAY.test(from) || !DAY.test(to) || from > to) return new NextResponse("Pick a date range.", { status: 400 });
  const db = createAdminClient();
  let body = "";
  if (kind === "invoices") body = qbInvoices(await qbOrders(db, from, to));
  else if (kind === "payments") body = qbPayments(await qbPaymentRows(db, from, to));
  else if (kind === "tax") body = csv([["Month", "State", "Orders", "Sales with tax", "Sales without tax (resale)", "Tax collected"], ...taxReport(await taxRows(db, from, to)).map((r) => [r.month, r.state, r.orders, usd(r.taxable), usd(r.exempt), usd(r.tax)])]);
  else return new NextResponse("Unknown download.", { status: 400 });
  await audit(me, "finance.download", null, { kind, from, to });
  return new NextResponse(body, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="hairvana-${kind}-${from}-to-${to}.csv"`, "cache-control": "no-store" } });
}
