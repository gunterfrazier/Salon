import { walkinsOpen } from "@/lib/walkins/server";
import { cookies } from "next/headers";
import Link from "next/link";
import Kiosk from "../app/kiosk/Kiosk";
import { KIOSK_COOKIE } from "@/lib/kiosk/device";
import { deviceFromKey } from "@/lib/kiosk/server";
import { featuresOf } from "@/lib/features/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { clockPunch, clockStatus, deviceCheckIn, deviceJoin, deviceLookup } from "./actions";
import { ClockPad, ExitKiosk } from "./KioskParts";
import ShopKiosk, { type KioskItem } from "./ShopKiosk";
import { shopProducts } from "@/lib/store/server";
import { directStorefront } from "@/lib/hairvana/store-server";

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
  const { data: b } = await db.from("businesses").select("name,slug,walkin_settings").eq("id", device.businessId).single();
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
  if (device.mode === "shop") {
    const [own, hv] = await Promise.all([shopProducts(db, device.businessId), directStorefront(db, device.businessId)]);
    const items: KioskItem[] = [
      ...own.map((p) => ({ id: p.id, name: p.name, brand: p.brand, size: [p.variant, p.size].filter(Boolean).join(" · "), priceCents: p.priceCents, photo: p.photo, description: "", source: "salon" as const, inStock: p.available > 0 })),
      ...hv.filter((p) => p.inStock).map((p) => ({ id: p.variantId, name: p.name, brand: p.brand, size: p.size, priceCents: p.priceCents, photo: p.photo, description: p.description, source: "hairvana" as const, inStock: true })),
    ];
    const site = (process.env.SITE_URL ?? "https://chairvana.app").replace(/\/$/, "");
    return <ShopKiosk salon={salon} shopUrl={`${site}/s/${b?.slug}/shop`} items={items} footer={exit} />;
  }
  if (device.mode === "staff_clock") return <ClockPad salon={salon} status={clockStatus} punch={clockPunch} footer={exit} />;
  return (
    <Kiosk salon={salon} walkins={await walkinsOpen(db, device.businessId, b?.walkin_settings)}
      api={{ lookup: deviceLookup, checkIn: deviceCheckIn, join: deviceJoin }} footer={exit} />
  );
}
