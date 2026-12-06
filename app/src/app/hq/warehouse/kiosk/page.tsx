import Link from "next/link";
import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import WarehouseNav from "../WarehouseNav";
import KioskAdmin from "./KioskAdmin";

export const metadata = { title: "Kiosks and lockers" };
export const dynamic = "force-dynamic";

export default async function Kiosks() {
  const staff = await requireHq(["warehouse", "orders"]);
  const db = createAdminClient();
  const [{ data: kiosks }, { data: lockers }, { data: inUse }] = await Promise.all([
    db.from("hv_kiosks").select("id,name,paired_at,last_seen_at,revoked_at,pair_expires_at").is("revoked_at", null).order("created_at"),
    db.from("hv_lockers").select("id,label,size,active").order("label"),
    db.from("hv_orders").select("id,number,locker_id,businesses(name)").eq("status", "ready_for_pickup").not("locker_id", "is", null),
  ]);
  const site = (process.env.SITE_URL ?? "https://chairvana.app").replace(/\/$/, "");
  return (
    <HqShell staff={staff} current="/hq/warehouse">
      <main className="mx-auto max-w-4xl space-y-4 px-4 py-6">
        <h1 className="text-2xl font-semibold">Kiosks and lockers</h1>
        <WarehouseNav current="/hq/warehouse/kiosk" />
        <p className="text-sm text-muted">The kiosk runs at <Link className="underline" href={`${site}/hvk`}>{site.replace(/^https?:\/\//, "")}/hvk</Link> on any tablet. Salons sign in with their phone number and the kiosk PIN their owner sets in Chairvana. Lockers are tracked here; the app shows the locker and pickup code, and electronic locks can be connected later.</p>
        <KioskAdmin
          kiosks={(kiosks ?? []).map((k) => ({ id: k.id, name: k.name, paired: !!k.paired_at, lastSeen: k.last_seen_at, pending: !k.paired_at && !!k.pair_expires_at && k.pair_expires_at > new Date().toISOString() }))}
          lockers={(lockers ?? []).map((l) => { const o = (inUse ?? []).find((x) => x.locker_id === l.id); return { id: l.id, label: l.label, size: l.size, active: l.active, holding: o ? `#${o.number} · ${(o.businesses as unknown as { name: string } | null)?.name ?? ""}` : null, orderId: o?.id ?? null }; })}
        />
      </main>
    </HqShell>
  );
}
