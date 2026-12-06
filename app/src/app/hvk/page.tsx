import { cookies } from "next/headers";
import { HVK_DEVICE, kioskFromKey } from "@/lib/hairvana/kiosk";
import { createAdminClient } from "@/lib/supabase/admin";
import HvKiosk from "./HvKiosk";

export const metadata = { title: "Hairvana kiosk", robots: { index: false } };
export const dynamic = "force-dynamic";

/** The Hairvana self-serve kiosk: salon pros order supplies and pick up orders. */
export default async function HairvanaKiosk() {
  const k = await kioskFromKey(createAdminClient(), (await cookies()).get(HVK_DEVICE)?.value);
  return <HvKiosk paired={!!k} name={k?.name ?? ""} />;
}
