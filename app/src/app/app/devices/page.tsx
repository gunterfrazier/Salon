import { StaffShell } from "@/components/StaffShell";
import When from "@/components/When";
import { requirePermission } from "@/lib/context";
import { KIOSK_MODES, type KioskMode } from "@/lib/kiosk/device";
import { createAdminClient } from "@/lib/supabase/admin";
import DevicesView from "./DevicesView";

export const metadata = { title: "Kiosk tablets" };
export const dynamic = "force-dynamic";

/** Tablets locked to one job (client check-in or the staff clock): set up, see, and revoke. */
export default async function DevicesPage() {
  const ctx = await requirePermission(["settings.salon", "time.manage"]);
  const { data } = await createAdminClient().from("kiosk_devices").select("id,name,mode,paired_at,last_seen_at,revoked_at")
    .eq("business_id", ctx.business.id).order("paired_at", { ascending: false }).limit(50);
  const when = (iso: string | null) => (iso ? <When at={iso} tz={ctx.business.timezone} as="datetime" year={false} /> : "never");
  return (
    <StaffShell current="/app/devices">
      <DevicesView devices={(data ?? []).map((d) => ({
        id: d.id as string, name: d.name as string, mode: KIOSK_MODES[d.mode as KioskMode]?.label ?? (d.mode as string),
        paired: when(d.paired_at as string), seen: when(d.last_seen_at as string | null), revoked: !!d.revoked_at,
      }))} />
    </StaffShell>
  );
}
