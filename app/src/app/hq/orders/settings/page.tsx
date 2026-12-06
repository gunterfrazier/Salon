import Link from "next/link";
import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";
import { dollars } from "@/lib/hairvana/catalog";
import { loadSettings } from "@/lib/hairvana/server";
import { createAdminClient } from "@/lib/supabase/admin";
import SupplySettingsForm from "./SupplySettingsForm";

export const metadata = { title: "Shipping and pickup" };
export const dynamic = "force-dynamic";

export default async function HqSupplySettings() {
  const staff = await requireHq(["orders", "finance"]);
  const db = createAdminClient();
  const s = await loadSettings(db);
  const { data: extra } = await db.from("hv_settings").select("ship_from,box_oz").maybeSingle();
  return (
    <HqShell staff={staff} current="/hq/orders">
      <main className="mx-auto max-w-2xl space-y-4 px-4 py-6">
        <nav><Link href="/hq/orders" className="text-sm font-semibold underline">Orders</Link></nav>
        <h1 className="text-2xl font-semibold">Shipping and pickup</h1>
        <p className="text-sm text-muted">What salons pay for delivery in the Supply portal, and where they pick up. The ship-from address is used for shipping labels.</p>
        <SupplySettingsForm initial={{ freeShipOver: dollars(s.freeShipOverCents), flatShip: dollars(s.flatShipCents), delivery: dollars(s.deliveryCents), pickupAddress: s.pickupAddress, pickupHours: s.pickupHours, orderEmail: s.orderEmail, shipFrom: (extra?.ship_from as Record<string, string> | null) ?? { name: "Hairvana", line1: "", line2: "", city: "", state: "", postal_code: "", phone: "" }, boxOz: String(extra?.box_oz ?? 8), storeShip: dollars(s.storeShipCents), storeFreeOver: dollars(s.storeFreeOverCents) }} />
      </main>
    </HqShell>
  );
}
