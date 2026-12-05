import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";
import { hasRole } from "@/lib/hq/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import CatalogNav from "../CatalogNav";
import TiersEditor from "./TiersEditor";

export const metadata = { title: "Price tiers" };
export const dynamic = "force-dynamic";

/** Discounts off wholesale for groups of salons. A salon's tier and its own prices are set on its HQ page. */
export default async function HqTiers() {
  const staff = await requireHq(["catalog", "finance", "orders"]);
  const db = createAdminClient();
  const [{ data: tiers }, { data: accounts }] = await Promise.all([db.from("hv_price_tiers").select("id,name,discount_bp,is_default").order("discount_bp"), db.from("hv_accounts").select("tier_id")]);
  const n = new Map<string, number>();
  for (const a of accounts ?? []) if (a.tier_id) n.set(a.tier_id as string, (n.get(a.tier_id as string) ?? 0) + 1);
  return (
    <HqShell staff={staff} current="/hq/catalog">
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-6">
        <h1 className="text-2xl font-semibold">Price tiers</h1>
        <CatalogNav current="/hq/catalog/tiers" />
        <p className="text-sm text-muted">Each tier takes a percent off wholesale (sale prices aren&rsquo;t discounted further). New salons start on the default tier. Set a salon&rsquo;s tier and any special prices on its page under Salons.</p>
        <TiersEditor canEdit={hasRole(staff.roles, ["catalog", "finance"])} tiers={(tiers ?? []).map((t) => ({ id: t.id as string, name: t.name as string, pct: String((t.discount_bp as number) / 100), isDefault: !!t.is_default, salons: n.get(t.id as string) ?? 0 }))} />
      </main>
    </HqShell>
  );
}
