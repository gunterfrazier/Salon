import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";
import { loyaltyRules } from "@/lib/hairvana/finance-server";
import { createAdminClient } from "@/lib/supabase/admin";
import FinanceNav from "../FinanceNav";
import LoyaltyForm from "./LoyaltyForm";

export const metadata = { title: "Salon loyalty" };
export const dynamic = "force-dynamic";

/** Loyalty points for salons on paid supply orders, turned into supply credit. */
export default async function Loyalty() {
  const staff = await requireHq(["finance"]);
  const db = createAdminClient();
  const [r, { data: ledger }, { data: biz }] = await Promise.all([loyaltyRules(db), db.from("hv_loyalty").select("business_id,change").limit(50000), db.from("businesses").select("id,name").eq("status", "active").order("name").limit(2000)]);
  const bal = new Map<string, number>();
  for (const l of ledger ?? []) bal.set(l.business_id, (bal.get(l.business_id) ?? 0) + l.change);
  const salons = (biz ?? []).map((b) => ({ id: b.id, name: b.name, points: bal.get(b.id) ?? 0 })).sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
  return (
    <HqShell staff={staff} current="/hq/finance">
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-6">
        <h1 className="text-2xl font-semibold">Salon loyalty</h1>
        <FinanceNav current="/hq/finance/loyalty" />
        <LoyaltyForm initial={{ on: r.on, perDollar: r.perDollar, redeemPoints: r.redeemPoints, redeemDollars: (r.redeemCents / 100).toFixed(2) }} salons={salons} />
      </main>
    </HqShell>
  );
}
