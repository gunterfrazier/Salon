import Link from "next/link";
import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";
import { fmt } from "@/lib/hairvana/catalog";
import { orderStatus } from "@/lib/hairvana/orders";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata = { title: "Orders" };
export const dynamic = "force-dynamic";

const VIEWS = [
  { key: "new", label: "New", statuses: ["placed"] },
  { key: "packing", label: "Being packed", statuses: ["processing"] },
  { key: "out", label: "Shipped / pickup", statuses: ["shipped", "ready_for_pickup"] },
  { key: "unpaid", label: "Waiting for payment", statuses: ["awaiting_payment"] },
  { key: "done", label: "Delivered", statuses: ["delivered"] },
  { key: "cancelled", label: "Cancelled", statuses: ["cancelled"] },
] as const;

export default async function HqOrders({ searchParams }: { searchParams: Promise<{ view?: string; q?: string }> }) {
  const staff = await requireHq(["orders", "warehouse", "finance"]);
  const sp = await searchParams;
  const view = VIEWS.find((v) => v.key === sp.view) ?? VIEWS[0];
  const db = createAdminClient();
  let q = db.from("hv_orders").select("id,number,status,payment_method,payment_status,fulfillment,total_cents,created_at,channel,customer,businesses(name)").in("status", [...view.statuses]).order("created_at", { ascending: view.key === "new" || view.key === "packing" }).limit(300);
  if (sp.q && /^\d+$/.test(sp.q)) q = q.eq("number", Number(sp.q));
  const [{ data }, counts] = await Promise.all([q, Promise.all(VIEWS.slice(0, 4).map((v) => db.from("hv_orders").select("id", { count: "exact", head: true }).in("status", [...v.statuses])))]);
  return (
    <HqShell staff={staff} current="/hq/orders">
      <main className="mx-auto max-w-5xl space-y-4 px-4 py-6">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div><h1 className="text-2xl font-semibold">Orders</h1><p className="text-sm text-muted">Salon supply orders, plus store sales Hairvana ships to salon clients. Oldest first while they need work.</p></div>
          <Link href="/hq/orders/settings" className="rounded-full border border-line px-4 py-2 text-sm font-semibold">Shipping and pickup</Link>
        </header>
        <div className="flex flex-wrap items-center gap-2">
          {VIEWS.map((v, i) => <Link key={v.key} href={`/hq/orders?view=${v.key}`} className={`rounded-full px-3 py-1.5 text-sm font-semibold ${v.key === view.key ? "bg-foreground text-background" : "border border-line"}`}>{v.label}{i < 4 ? ` (${counts[i].count ?? 0})` : ""}</Link>)}
          <form action="/hq/orders" className="ml-auto"><input type="hidden" name="view" value={view.key} /><input name="q" defaultValue={sp.q ?? ""} placeholder="Order #" aria-label="Find an order" className="w-28 rounded-xl border border-line bg-surface px-3 py-1.5 text-sm" /></form>
        </div>
        {!(data ?? []).length ? <p className="rounded-2xl border border-line bg-surface p-4 text-sm text-muted">Nothing here.</p> : (
          <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
            {(data ?? []).map((o) => (
              <li key={o.id}>
                <Link href={`/hq/orders/${o.id}`} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm hover:bg-background">
                  <span><span className="font-semibold">#{o.number} · {(o.businesses as unknown as { name: string } | null)?.name ?? "Salon"}</span>{o.channel === "store" && <span className="ml-2 rounded-full bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-900 dark:bg-violet-900/40 dark:text-violet-100">Store sale · ship to {(o.customer as { name?: string } | null)?.name}</span>}<span className="block text-xs text-muted">{new Date(o.created_at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} · {o.fulfillment === "ship" ? "Ship" : o.fulfillment === "pickup" ? "Pickup" : "Local delivery"} · {o.payment_method === "terms" ? `On account (${o.payment_status})` : o.payment_status === "paid" ? "Paid online" : "Card/bank pending"}</span></span>
                  <span className="text-right"><span className="block font-semibold tabular-nums">{fmt(o.total_cents)}</span><span className="text-xs text-muted">{orderStatus(o.status).hq}</span></span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </HqShell>
  );
}
