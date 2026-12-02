import { cookies } from "next/headers";
import Link from "next/link";
import Kiosk from "../app/kiosk/Kiosk";
import { cleanWalkinSettings } from "@/lib/walkins/engine";
import { KIOSK_COOKIE } from "@/lib/kiosk/device";
import { deviceFromKey } from "@/lib/kiosk/server";
import { featuresOf } from "@/lib/features/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { clockPunch, clockStatus, deviceCheckIn, deviceJoin, deviceLookup } from "./actions";
import { ClockPad, ExitKiosk } from "./KioskParts";

export const metadata = { title: "Kiosk", robots: { index: false } };
export const dynamic = "force-dynamic";

/** A locked kiosk tablet: client check-in or the staff clock, with no staff sign-in. */
export default async function LockedKioskPage() {
  const db = createAdminClient();
  const device = await deviceFromKey(db, (await cookies()).get(KIOSK_COOKIE)?.value);
  if (!device) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="font-display text-3xl">This tablet isn&apos;t a kiosk</h1>
        <p className="text-muted">A manager can sign in and lock it under Front desk › Kiosk tablets.</p>
        <Link href="/app/login" className="rounded-xl bg-foreground px-5 py-3 font-semibold text-background">Sign in</Link>
      </main>
    );
  }
  const { data: b } = await db.from("businesses").select("name,walkin_settings").eq("id", device.businessId).single();
  const salon = (b?.name as string) ?? "Salon";
  const exit = <ExitKiosk />;
  if (!(await featuresOf(device.businessId, db)).has("kiosk")) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="font-display text-3xl">Kiosk tablets are turned off</h1>
        <p className="text-muted">{salon}&apos;s owner turned this off. Please check in at the desk.</p>
        {exit}
      </main>
    );
  }
  if (device.mode === "staff_clock") return <ClockPad salon={salon} status={clockStatus} punch={clockPunch} footer={exit} />;
  return (
    <Kiosk salon={salon} walkins={cleanWalkinSettings(b?.walkin_settings).mode !== "off"}
      api={{ lookup: deviceLookup, checkIn: deviceCheckIn, join: deviceJoin }} footer={exit} />
  );
}
