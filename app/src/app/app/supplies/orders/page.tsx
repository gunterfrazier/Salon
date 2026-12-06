import Link from "next/link";
import { StaffShell } from "@/components/StaffShell";
import { requirePermission } from "@/lib/context";
import { fmt } from "@/lib/hairvana/catalog";
import { orderStatus } from "@/lib/hairvana/orders";
import { createAdminClient } from "@/lib/supabase/admin";
import SuppliesNav from "../SuppliesNav";

export const metadata = { title: "Supply orders" };
export const dynamic = "force-dynamic";

export default async function SupplyOrders() {
  const ctx = await requirePermission("inventory.order");
  const { data } = await createAdminClient().from("hv_orders").select("id,number,status,payment_status,payment_method,total_cents,created_at,placed_by_name,due_on").eq("business_id", ctx.business.id).eq("channel", "supply").order("created_at", { ascending: false }).limit(200);
  return (
    <StaffShell current="/app/supplies">
      <main className="mx-auto max-w-4xl space-y-4 px-4 py-5">
        <h1 className="text-2xl font-semibold">Supply orders</h1>
        <SuppliesNav current="/app/supplies/orders" />
        {!(data ?? []).length ? <p className="rounded-2xl border border-line bg-surface p-4 text-sm text-muted">No orders yet.</p> : (
          <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
            {(data ?? []).map((o) => (
              <li key={o.id}>
                <Link href={`/app/supplies/orders/${o.id}`} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm hover:bg-background">
                  <span><span className="font-semibold">Order #{o.number}</span><span className="block text-xs text-muted">{new Date(o.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })} · {o.placed_by_name}{o.payment_method === "terms" ? ` · on account${o.payment_status === "invoiced" && o.due_on ? `, due ${new Date(`${o.due_on}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}` : o.payment_status === "paid" ? ", paid" : ""}` : ""}</span></span>
                  <span className="text-right"><span className="block font-semibold tabular-nums">{fmt(o.total_cents)}</span><span className={`text-xs ${o.status === "awaiting_payment" ? "font-semibold text-amber-700 dark:text-amber-300" : "text-muted"}`}>{orderStatus(o.status).salon}</span></span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </StaffShell>
  );
}
