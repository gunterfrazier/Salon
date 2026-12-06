import Link from "next/link";
import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";
import { hasRole } from "@/lib/hq/roles";
import { loadRun, mapLink } from "@/lib/hairvana/runs";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIn } from "@/lib/time/zone";
import DeliveryNav from "./DeliveryNav";
import StartRun from "./StartRun";

export const metadata = { title: "Delivery" };
export const dynamic = "force-dynamic";

const ZONE = process.env.HQ_TIMEZONE ?? "America/Chicago";
const STATUS: Record<string, string> = { placed: "Not packed yet", processing: "Packed", shipped: "On the truck", delivered: "Delivered" };

/** Today's local delivery run: drivers see their own route; dispatch can see any route and day. */
export default async function Delivery({ searchParams }: { searchParams: Promise<{ route?: string; day?: string }> }) {
  const staff = await requireHq(["driver", "orders", "warehouse"]);
  const sp = await searchParams;
  const manage = hasRole(staff.roles, ["orders", "warehouse"], "view");
  const db = createAdminClient();
  const { data: routes } = await db.from("hv_routes").select("id,name,weekdays,driver_id,active,hq_staff(name)").eq("active", true).order("name");
  const mine = (routes ?? []).filter((r) => r.driver_id === staff.id);
  const visible = manage ? routes ?? [] : mine;
  const route = visible.find((r) => r.id === sp.route) ?? mine[0] ?? visible[0];
  const today = todayIn(ZONE);
  const day = manage && /^\d{4}-\d{2}-\d{2}$/.test(sp.day ?? "") ? sp.day! : today;
  const stops = route ? await loadRun(db, route.id, day) : [];
  const left = stops.filter((s) => s.status !== "delivered");
  const canDrive = hasRole(staff.roles, ["driver", "orders", "warehouse"]);
  return (
    <HqShell staff={staff} current="/hq/delivery">
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-6">
        <h1 className="text-2xl font-semibold">Delivery</h1>
        <DeliveryNav current="/hq/delivery" manage={manage} />
        {!visible.length ? (
          <p className="rounded-2xl border border-line bg-surface p-4 text-sm">{manage ? <>No delivery routes yet. <Link className="font-semibold underline" href="/hq/delivery/routes">Set one up</Link>.</> : "You're not assigned to a route yet. Ask a manager."}</p>
        ) : (
          <>
            <form className="flex flex-wrap items-end gap-2 text-sm">
              {visible.length > 1 && <label>Route<select name="route" defaultValue={route?.id} className="mt-1 block rounded-xl border border-line bg-background px-3 py-2">{visible.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>}
              {manage && <label>Day<input type="date" name="day" defaultValue={day} className="mt-1 block rounded-xl border border-line bg-background px-3 py-2" /></label>}
              {(visible.length > 1 || manage) && <button className="rounded-full border border-line px-4 py-2 font-semibold">Show</button>}
            </form>
            <p className="text-sm text-muted">{route?.name}{(route?.hq_staff as unknown as { name: string } | null)?.name ? ` · driver ${(route?.hq_staff as unknown as { name: string }).name}` : ""} · {new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" })} · {left.length} of {stops.length} stops left</p>
            {canDrive && day === today && stops.some((s) => s.status === "processing") && <StartRun orderIds={stops.filter((s) => s.status === "processing").map((s) => s.orderId)} />}
            {!stops.length && <p className="rounded-2xl border border-line bg-surface p-4 text-sm">Nothing to deliver on this route{day === today ? " today" : " that day"}.</p>}
            <ol className="space-y-2">
              {stops.map((s, i) => {
                const map = mapLink(s.address, s.lat, s.lng);
                const done = s.status === "delivered";
                return (
                  <li key={s.id} className={`rounded-2xl border border-line bg-surface p-3 text-sm ${done ? "opacity-60" : ""}`}>
                    <div className="flex items-start gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-foreground font-semibold text-background">{done ? "✓" : i + 1}</span>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold">{s.salon} <span className="font-normal text-muted">· order #{s.number} · {s.boxes} items</span></p>
                        {s.address && <p className="text-muted">{[s.address.line1, s.address.line2, s.address.city].filter(Boolean).join(", ")}</p>}
                        <p className={s.late || s.status === "placed" ? "font-semibold text-amber-700 dark:text-amber-300" : "text-muted"}>{done ? `Delivered${s.deliveredTo ? `, received by ${s.deliveredTo}` : ""}` : STATUS[s.status]}{s.late ? ` · carried over from ${s.deliveryOn}` : ""}</p>
                        {s.note && <p className="text-xs">Salon note: {s.note}</p>}
                      </div>
                    </div>
                    {!done && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {map && <a href={map} target="_blank" rel="noreferrer" className="rounded-full border border-line px-3 py-1.5 font-semibold">Directions</a>}
                        {s.phone && <a href={`tel:${s.phone}`} className="rounded-full border border-line px-3 py-1.5 font-semibold">Call</a>}
                        {canDrive && s.status !== "placed" && <Link href={`/hq/delivery/stop/${s.orderId}`} className="rounded-full bg-foreground px-4 py-1.5 font-semibold text-background">Deliver</Link>}
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          </>
        )}
      </main>
    </HqShell>
  );
}
