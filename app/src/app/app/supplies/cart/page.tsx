import { StaffShell } from "@/components/StaffShell";
import { requirePermission } from "@/lib/context";
import { loadAccount, loadSettings } from "@/lib/hairvana/server";
import { createAdminClient } from "@/lib/supabase/admin";
import SuppliesNav from "../SuppliesNav";
import CartView from "./CartView";

export const metadata = { title: "Supply cart" };
export const dynamic = "force-dynamic";

export default async function SupplyCart() {
  const ctx = await requirePermission("inventory.order");
  const db = createAdminClient();
  const [acct, s, { data: biz }] = await Promise.all([loadAccount(db, ctx.business.id), loadSettings(db), db.from("businesses").select("name,street,city,state,zip").eq("id", ctx.business.id).single()]);
  const address = acct.shipTo ?? { name: biz?.name ?? "", line1: biz?.street ?? "", line2: "", city: biz?.city ?? "", state: biz?.state ?? "", postal_code: biz?.zip ?? "" };
  return (
    <StaffShell current="/app/supplies">
      <main className="mx-auto max-w-4xl space-y-4 px-4 py-5">
        <h1 className="text-2xl font-semibold">Cart</h1>
        <SuppliesNav current="/app/supplies/cart" />
        <CartView businessId={ctx.business.id} address={address as Record<string, string>} pickup={{ address: s.pickupAddress, hours: s.pickupHours }} freeShipOver={s.freeShipOverCents} />
      </main>
    </StaffShell>
  );
}
