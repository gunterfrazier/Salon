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
  const s = await loadSettings(createAdminClient());
  return (
    <HqShell staff={staff} current="/hq/orders">
      <main className="mx-auto max-w-2xl space-y-4 px-4 py-6">
        <nav><Link href="/hq/orders" className="text-sm font-semibold underline">Orders</Link></nav>
        <h1 className="text-2xl font-semibold">Shipping and pickup</h1>
        <p className="text-sm text-muted">What salons pay for delivery in the Supply portal, and where they pick up. Shipping labels and live carrier rates come with the warehouse release.</p>
        <SupplySettingsForm initial={{ freeShipOver: dollars(s.freeShipOverCents), flatShip: dollars(s.flatShipCents), delivery: dollars(s.deliveryCents), pickupAddress: s.pickupAddress, pickupHours: s.pickupHours, orderEmail: s.orderEmail }} />
      </main>
    </HqShell>
  );
}
