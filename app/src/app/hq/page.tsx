import Link from "next/link";
import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";
import { hasRole } from "@/lib/hq/roles";
import { firstReplyDue } from "@/lib/support/tickets";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata = { title: "Home" };
export const dynamic = "force-dynamic";

const since = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

/** HQ home: what needs attention today, and what's coming in the next releases. */
export default async function HqHome({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const staff = await requireHq();
  const sp = await searchParams;
  const db = createAdminClient();
  const sees = hasRole(staff.roles, ["support", "finance", "orders"], "view");
  const [{ count: pending }, { count: salons }, { count: newSalons }, { count: feedback }] = sees
    ? await Promise.all([
        db.from("salon_applications").select("id", { count: "exact", head: true }).eq("status", "pending"),
        db.from("businesses").select("id", { count: "exact", head: true }).eq("status", "approved"),
        db.from("businesses").select("id", { count: "exact", head: true }).gte("created_at", since(30)),
        db.from("app_feedback").select("id", { count: "exact", head: true }).gte("created_at", since(7)),
      ])
    : [{ count: 0 }, { count: 0 }, { count: 0 }, { count: 0 }];
  const card = "rounded-2xl border border-line bg-surface p-4";
  const support = hasRole(staff.roles, ["support"], "view");
  const { data: openTickets } = support ? await db.from("support_tickets").select("priority,created_at,first_response_at").in("status", ["new", "open"]) : { data: [] };
  const sees2 = hasRole(staff.roles, ["orders", "warehouse"], "view");
  const [{ count: newOrders }, { count: packing }] = sees2 ? await Promise.all([db.from("hv_orders").select("id", { count: "exact", head: true }).eq("status", "placed"), db.from("hv_orders").select("id", { count: "exact", head: true }).eq("status", "processing")]) : [{ count: 0 }, { count: 0 }];
  const late = (openTickets ?? []).filter((t) => firstReplyDue(t as { priority: string; created_at: string; first_response_at: string | null }).late).length;
  return (
    <HqShell staff={staff} current="/hq">
      <main className="mx-auto max-w-5xl space-y-5 px-4 py-6">
        <header>
          <h1 className="text-2xl font-semibold">Good to see you, {staff.name.split(" ")[0]}</h1>
          <p className="text-sm text-muted">Chairvana and Hairvana operations.</p>
        </header>
        {sp.denied && <p role="alert" className="rounded-xl border border-line bg-surface p-3 text-sm">Your role doesn&rsquo;t include that page. An owner can change your roles under Employees.</p>}
        {hasRole(staff.roles, ["orders", "warehouse"], "view") && (
          <section className="grid gap-3 sm:grid-cols-2">
            <Link href="/hq/orders?view=new" className={card}><p className="text-sm text-muted">New supply orders</p><p className="mt-1 text-3xl font-semibold tabular-nums">{newOrders ?? 0}</p></Link>
            <Link href="/hq/orders?view=packing" className={card}><p className="text-sm text-muted">Being packed</p><p className="mt-1 text-3xl font-semibold tabular-nums">{packing ?? 0}</p></Link>
          </section>
        )}
        {support && (
          <section className="grid gap-3 sm:grid-cols-2">
            <Link href="/hq/support" className={card}><p className="text-sm text-muted">Tickets needing us</p><p className="mt-1 text-3xl font-semibold tabular-nums">{(openTickets ?? []).length}</p></Link>
            <Link href="/hq/support" className={`${card} ${late ? "border-red-600/60" : ""}`}><p className="text-sm text-muted">Past the first-reply goal</p><p className={`mt-1 text-3xl font-semibold tabular-nums ${late ? "text-red-700 dark:text-red-300" : ""}`}>{late}</p></Link>
          </section>
        )}
        {sees && (
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Link href="/hq/salons" className={card}><p className="text-sm text-muted">Salon requests waiting</p><p className="mt-1 text-3xl font-semibold tabular-nums">{pending ?? 0}</p></Link>
            <Link href="/hq/salons" className={card}><p className="text-sm text-muted">Live salons</p><p className="mt-1 text-3xl font-semibold tabular-nums">{salons ?? 0}</p></Link>
            <Link href="/hq/salons" className={card}><p className="text-sm text-muted">New salons, last 30 days</p><p className="mt-1 text-3xl font-semibold tabular-nums">{newSalons ?? 0}</p></Link>
            <Link href="/hq/app-feedback" className={card}><p className="text-sm text-muted">App feedback, last 7 days</p><p className="mt-1 text-3xl font-semibold tabular-nums">{feedback ?? 0}</p></Link>
          </section>
        )}
        <section className={card}>
          <h2 className="font-semibold">Coming next</h2>
          <ul className="mt-2 space-y-1 text-sm text-muted">
            <li><strong className="text-foreground">Warehouse:</strong> stock by bin and lot, purchase orders, pick and pack, shipping labels.</li>
            <li><strong className="text-foreground">Drop-ship, local delivery and finance</strong> after that.</li>
          </ul>
        </section>
      </main>
    </HqShell>
  );
}
