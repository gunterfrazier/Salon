import { createAdminClient } from "@/lib/supabase/admin";
import { icsFile, salonAddress } from "@/lib/calendar/event";

/**
 * An appointment's calendar file, from the private link in the client's
 * confirmation. Opening it on a phone or computer offers to add the visit to
 * that device's calendar, at the right time in the device's own zone.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const id = token.replace(/\.ics$/, "");
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response("Not found", { status: 404 });
  const db = createAdminClient();
  const { data: a } = await db
    .from("appointments")
    .select("id,start_at,end_at,status,businesses(name,slug,street,city,state,zip,phone),appointment_services(sort,services(name))")
    .eq("calendar_token", id)
    .maybeSingle();
  if (!a) return new Response("Not found", { status: 404 });
  const b = a.businesses as unknown as { name: string; slug: string | null; street: string | null; city: string | null; state: string | null; zip: string | null; phone: string | null } | null;
  const services = [...((a.appointment_services as unknown as { sort: number; services: { name: string } | null }[]) ?? [])].sort((x, y) => x.sort - y.sort).map((l) => l.services?.name ?? "Service");
  const site = process.env.SITE_URL ?? "https://chairvana.app";
  const details = [
    services.join(", "),
    b?.phone ? `Salon: ${b.phone}` : null,
    `Change or cancel: ${site}/app/me`,
  ].filter(Boolean).join("\n");
  const body = icsFile({
    uid: `${a.id}@chairvana.app`,
    start: new Date(a.start_at as string),
    end: new Date(a.end_at as string),
    title: `${services.join(", ")} at ${b?.name ?? "the salon"}`,
    location: b ? salonAddress(b) : null,
    details,
    cancelled: a.status === "cancelled" || a.status === "no_show",
  });
  return new Response(body, {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition": `inline; filename="appointment.ics"`,
      "cache-control": "private, no-store",
    },
  });
}
