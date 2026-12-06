import Link from "next/link";
import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";
import { fmt } from "@/lib/hairvana/catalog";
import { reasonLabel } from "@/lib/hairvana/delivery";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata = { title: "Returns" };
export const dynamic = "force-dynamic";

const RETURN_STATUS: Record<string, string> = { requested: "New", approved: "Approved", rejected: "Rejected", received: "Received", closed: "Closed" };
const TABS = [{ key: "open", label: "Open" }, { key: "closed", label: "Done" }];

export default async function HqReturns({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const staff = await requireHq(["orders", "warehouse", "finance"]);
  const sp = await searchParams;
  const show = sp.show === "closed" ? "closed" : "open";
  const db = createAdminClient();
  const { data } = await db.from("hv_returns").select("id,number,status,reason,send_back,credit_cents,created_at,return_tracking,businesses(name),hv_orders(number)").in("status", show === "open" ? ["requested", "approved"] : ["rejected", "received", "closed"]).order("created_at", { ascending: show === "open" }).limit(200);
  return (
    <HqShell staff={staff} current="/hq/returns">
      <main className="mx-auto max-w-4xl space-y-4 px-4 py-6">
        <h1 className="text-2xl font-semibold">Returns and problems</h1>
        <nav aria-label="Returns" className="flex gap-2">{TABS.map((t) => <Link key={t.key} href={`/hq/returns?show=${t.key}`} aria-current={show === t.key ? "page" : undefined} className={`rounded-full px-3 py-1.5 text-sm font-semibold ${show === t.key ? "bg-foreground text-background" : "border border-line"}`}>{t.label}</Link>)}</nav>
        {!data?.length ? <p className="rounded-2xl border border-line bg-surface p-4 text-sm text-muted">{show === "open" ? "No open returns." : "Nothing here yet."}</p> : (
          <ul className="divide-y divide-line rounded-2xl border border-line bg-surface text-sm">
            {data.map((r) => (
              <li key={r.id}><Link href={`/hq/returns/${r.id}`} className="flex flex-wrap items-center gap-3 p-3 hover:bg-background">
                <span className="w-14 font-semibold">#{r.number}</span>
                <span className="min-w-0 flex-1">{(r.businesses as unknown as { name: string } | null)?.name}<span className="block text-xs text-muted">{reasonLabel(r.reason)} · order #{(r.hv_orders as unknown as { number: number } | null)?.number} · {new Date(r.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}{r.status === "approved" && r.send_back ? (r.return_tracking ? " · coming back" : " · waiting on return") : ""}</span></span>
                {r.credit_cents > 0 && <span className="tabular-nums">{fmt(r.credit_cents)}</span>}
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${r.status === "requested" ? "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100" : "border border-line"}`}>{RETURN_STATUS[r.status]}</span>
              </Link></li>
            ))}
          </ul>
        )}
      </main>
    </HqShell>
  );
}
