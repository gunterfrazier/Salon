import Link from "next/link";
import { notFound } from "next/navigation";
import { StaffShell } from "@/components/StaffShell";
import { requirePermission } from "@/lib/context";
import { canReport, RETURN_DAYS } from "@/lib/hairvana/delivery";
import { createAdminClient } from "@/lib/supabase/admin";
import ReportForm from "./ReportForm";

export const metadata = { title: "Report a problem" };
export const dynamic = "force-dynamic";

export default async function ReportProblem({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePermission("inventory.order");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = createAdminClient();
  const { data: o } = await db.from("hv_orders").select("id,number,status,delivered_at,shipped_at,hv_order_lines(id,sku,name,qty)").eq("id", id).eq("business_id", ctx.business.id).eq("channel", "supply").maybeSingle();
  if (!o) notFound();
  const ok = canReport(o);
  return (
    <StaffShell current="/app/supplies">
      <main className="mx-auto max-w-2xl space-y-4 px-4 py-5">
        <nav><Link href={`/app/supplies/orders/${o.id}`} className="text-sm font-semibold underline">Order #{o.number}</Link></nav>
        <h1 className="text-2xl font-semibold">Report a problem</h1>
        {ok ? (
          <>
            <p className="text-sm text-muted">Tell us what went wrong. We usually answer within a business day, with a credit, a replacement or a free return label.</p>
            <ReportForm orderId={o.id} lines={(o.hv_order_lines as { id: string; sku: string; name: string; qty: number }[])} />
          </>
        ) : (
          <p className="rounded-2xl border border-line bg-surface p-4 text-sm">Problems can be reported up to {RETURN_DAYS} days after delivery. For anything else, <Link className="font-semibold underline" href="/app/help">open a help ticket</Link>.</p>
        )}
      </main>
    </StaffShell>
  );
}
