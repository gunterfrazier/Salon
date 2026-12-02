import Link from "next/link";
import { StaffShell } from "@/components/StaffShell";
import { requirePermission } from "@/lib/context";
import { MANUAL_METHODS } from "@/lib/data/calendar";
import { mergeMethods } from "@/lib/payments/settings";
import { staffOrders } from "@/lib/store/server";
import { createAdminClient } from "@/lib/supabase/admin";
import OrdersView from "./OrdersView";

export const metadata = { title: "Online orders" };
export const dynamic = "force-dynamic";

/** Pickup orders from the online store: get them ready, ring them up at pickup, or cancel. */
export default async function OrdersPage() {
  const ctx = await requirePermission("sell");
  const db = createAdminClient();
  const [open, closed, { data: b }] = await Promise.all([
    staffOrders(db, ctx.business.id, true),
    staffOrders(db, ctx.business.id, false),
    db.from("businesses").select("slug").eq("id", ctx.business.id).single(),
  ]);
  const enabled = new Set(mergeMethods(ctx.business.payment_methods).filter((m) => m.enabled).map((m) => m.key));
  const when = (iso: string) => new Intl.DateTimeFormat("en-US", { timeZone: ctx.business.timezone, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
  return (
    <StaffShell current="/app/sell" feature="storefront">
      <main className="mx-auto max-w-3xl space-y-6 px-4 py-4">
        <header className="space-y-1">
          <p className="text-sm"><Link href="/app/sell" className="underline">← Sell</Link></p>
          <h1 className="font-display text-3xl">Online orders</h1>
          <p className="text-sm text-muted">
            Orders from your online shop{b?.slug ? <> (<Link href={`/s/${b.slug}/shop`} className="underline">see it</Link>)</> : null}. Items are held for the buyer; ring them up when they pick up. Choose what&apos;s for sale online under Inventory → Online.
          </p>
        </header>
        <OrdersView
          open={open.map((o) => ({ ...o, created: when(o.createdAt), expires: when(o.expiresAt) }))}
          closed={closed.map((o) => ({ ...o, created: when(o.createdAt), expires: when(o.expiresAt) }))}
          methods={MANUAL_METHODS.filter((m) => m.key === "cash" || m.key === "other" || enabled.has(m.key)).map((m) => ({ key: m.key, label: m.label }))}
        />
      </main>
    </StaffShell>
  );
}
