import Link from "next/link";
import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";
import { fmt } from "@/lib/hairvana/catalog";
import { healthFor } from "@/lib/hairvana/finance-server";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIn } from "@/lib/time/zone";
import FinanceNav from "../FinanceNav";

export const metadata = { title: "Account health" };
export const dynamic = "force-dynamic";

const BAND = { good: "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-100", watch: "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100", risk: "bg-red-100 text-red-900 dark:bg-red-900/40 dark:text-red-100" };

/** Every salon, least healthy first: ordering, paying and using the app. */
export default async function Health() {
  const staff = await requireHq(["finance"]);
  const rows = await healthFor(createAdminClient(), todayIn(process.env.HQ_TIMEZONE ?? "America/Chicago"));
  return (
    <HqShell staff={staff} current="/hq/finance">
      <main className="mx-auto max-w-4xl space-y-4 px-4 py-6">
        <h1 className="text-2xl font-semibold">Account health</h1>
        <FinanceNav current="/hq/finance/accounts" />
        <p className="text-sm text-muted">Score out of 100 from supply ordering (how recent, and spend against the 90 days before), late invoices, holds, open help tickets and whether the salon booked anything in Chairvana this week.</p>
        <ul className="divide-y divide-line rounded-2xl border border-line bg-surface text-sm">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 p-3">
              <span className={`w-12 rounded-full px-2 py-1 text-center font-semibold tabular-nums ${BAND[r.band]}`}>{r.score}</span>
              <span className="min-w-0 flex-1"><Link className="font-semibold underline" href={`/hq/salons/${r.id}`}>{r.name}</Link><span className="block text-xs text-muted">{r.reasons.length ? r.reasons.join(" · ") : "All good"}</span></span>
              <span className="text-right text-xs text-muted">{fmt(r.spend90)} in 90 days<br />{r.lastOrderOn ? `last order ${r.lastOrderOn}` : "no orders"}</span>
            </li>
          ))}
          {!rows.length && <li className="p-3 text-muted">No active salons.</li>}
        </ul>
      </main>
    </HqShell>
  );
}
