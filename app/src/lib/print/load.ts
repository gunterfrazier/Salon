import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { formatDateTime, formatDay, formatTime, wallParts } from "../time/zone";
import type { AppointmentCardData, GiftCardData, ReceiptData, SalonHeader } from "./documents";

export const METHOD: Record<string, string> = { cash: "Cash", venmo_direct: "Venmo", cash_app_direct: "Cash App", zelle: "Zelle", paypal_me: "PayPal", apple_cash: "Apple Cash", gift_card: "Gift card", other: "Other", card: "Card", venmo: "Venmo", paypal: "PayPal", apple_pay: "Apple Pay", google_pay: "Google Pay", cash_app_pay: "Cash App Pay" };
const UUID = /^[0-9a-f-]{36}$/i;
const site = () => (process.env.SITE_URL ?? "https://chairvana.app").replace(/\/$/, "");

type Biz = { id: string; name: string; timezone: string };

export async function salonHeader(db: SupabaseClient, businessId: string): Promise<SalonHeader & { slug: string | null }> {
  const { data: b } = await db.from("businesses").select("name,street,city,state,phone,slug").eq("id", businessId).single();
  const address = [b?.street, [b?.city, b?.state].filter(Boolean).join(", ")].filter(Boolean).join(", ") || null;
  return { name: (b?.name as string) ?? "Salon", address, phone: (b?.phone as string | null) ?? null, web: b?.slug ? `${site().replace(/^https?:\/\//, "")}/s/${b.slug}` : null, slug: (b?.slug as string | null) ?? null };
}

/** A completed visit's receipt (ref.appointment) or a quick sale's (ref.sale). Null when it isn't this salon's. */
export async function loadReceipt(db: SupabaseClient, biz: Biz, ref: { appointment?: string; sale?: string }): Promise<ReceiptData | null> {
  const lines: { name: string; cents: number }[] = [];
  let when: Date;
  let client: string | null = null;
  let pays: { kind: string; method: string; amount_cents: number; status: string }[] = [];
  const qty = (q: unknown) => (Number(q) === 1 ? "" : `${Number(q)} × `);
  if (ref.appointment && UUID.test(ref.appointment)) {
    const { data: a } = await db.from("appointments")
      .select("id,start_at,status,clients(first_name,last_name),appointment_services(sort,price_quoted_cents,services(name))")
      .eq("business_id", biz.id).eq("id", ref.appointment).maybeSingle();
    if (!a || a.status !== "completed") return null;
    when = new Date(a.start_at as string);
    const c = a.clients as unknown as { first_name: string; last_name: string | null } | null;
    client = c ? [c.first_name, c.last_name].filter(Boolean).join(" ") : null;
    for (const l of [...((a.appointment_services as unknown as { sort: number; price_quoted_cents: number; services: { name: string } | null }[]) ?? [])].sort((x, y) => x.sort - y.sort)) {
      lines.push({ name: l.services?.name ?? "Service", cents: l.price_quoted_cents });
    }
    const [{ data: items }, { data: p }] = await Promise.all([
      db.from("sale_items").select("name,qty,price_cents").eq("appointment_id", a.id),
      db.from("payments").select("kind,method,amount_cents,status").eq("appointment_id", a.id),
    ]);
    for (const it of items ?? []) lines.push({ name: `${qty(it.qty)}${it.name}`, cents: Math.round(Number(it.qty) * (it.price_cents as number)) });
    pays = (p ?? []) as typeof pays;
  } else if (ref.sale && UUID.test(ref.sale)) {
    const { data: items } = await db.from("sale_items").select("name,qty,price_cents,created_at,clients(first_name,last_name)").eq("business_id", biz.id).eq("sale_id", ref.sale);
    if (!items?.length) return null;
    when = new Date(items[0].created_at as string);
    const c = items[0].clients as unknown as { first_name: string; last_name: string | null } | null;
    client = c ? [c.first_name, c.last_name].filter(Boolean).join(" ") : null;
    for (const it of items) lines.push({ name: `${qty(it.qty)}${it.name}`, cents: Math.round(Number(it.qty) * (it.price_cents as number)) });
    const { data: p } = await db.from("payments").select("kind,method,amount_cents,status").eq("business_id", biz.id).eq("note", `sale:${ref.sale}`);
    pays = (p ?? []) as typeof pays;
  } else return null;

  const ok = pays.filter((p) => p.status === "succeeded");
  const sum = (k: string) => ok.filter((p) => p.kind === k).reduce((n, p) => n + p.amount_cents, 0);
  const tip = sum("tip");
  const deposit = sum("deposit");
  const refunded = Math.abs(sum("refund"));
  const subtotal = lines.reduce((n, l) => n + l.cents, 0);
  const byMethod = new Map<string, number>();
  for (const p of ok.filter((x) => !["deposit", "refund"].includes(x.kind))) byMethod.set(p.method, (byMethod.get(p.method) ?? 0) + p.amount_cents);
  const paidTotal = deposit + [...byMethod.values()].reduce((n, c) => n + c, 0);
  const header = await salonHeader(db, biz.id);
  return {
    salon: header, when: formatDateTime(when, biz.timezone), client, lines, subtotal, tip, deposit, refunded,
    paid: [...byMethod].map(([m, cents]) => ({ method: METHOD[m] ?? m, cents })),
    owed: Math.max(0, subtotal + tip - paidTotal),
    footer: header.web ? `Book your next visit: ${header.web}` : null,
  };
}

export async function loadGiftCard(db: SupabaseClient, biz: Biz, id: string): Promise<(GiftCardData & { status: string }) | null> {
  if (!UUID.test(id)) return null;
  const { data: c } = await db.from("gift_cards").select("code,initial_cents,balance_cents,recipient_name,message,expires_on,status").eq("id", id).eq("business_id", biz.id).maybeSingle();
  if (!c) return null;
  const header = await salonHeader(db, biz.id);
  return {
    salon: header, code: c.code as string, amountCents: c.initial_cents as number, balanceCents: c.balance_cents as number,
    recipient: c.recipient_name as string | null, message: c.message as string | null,
    expires: c.expires_on ? new Date(`${c.expires_on}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "long", day: "numeric", year: "numeric" }) : null,
    checkUrl: header.slug ? `${site()}/s/${header.slug}` : null, status: c.status as string,
  };
}

export async function loadAppointmentCard(db: SupabaseClient, biz: Biz, id: string): Promise<AppointmentCardData | null> {
  if (!UUID.test(id)) return null;
  const { data: a } = await db.from("appointments")
    .select("start_at,status,clients(first_name),staff:staff_id(display_name),appointment_services(sort,services(name))")
    .eq("business_id", biz.id).eq("id", id).maybeSingle();
  if (!a || ["cancelled", "no_show"].includes(a.status as string)) return null;
  const start = new Date(a.start_at as string);
  const header = await salonHeader(db, biz.id);
  const lines = [...((a.appointment_services as unknown as { sort: number; services: { name: string } | null }[]) ?? [])].sort((x, y) => x.sort - y.sort);
  return {
    salon: header,
    client: (a.clients as unknown as { first_name: string } | null)?.first_name ?? null,
    when: `${formatDay(wallParts(start, biz.timezone).date, { weekday: "long", month: "long", day: "numeric" })} at ${formatTime(start, biz.timezone)}`,
    stylist: (a.staff as unknown as { display_name: string } | null)?.display_name ?? null,
    services: lines.map((l) => l.services?.name ?? "Service"),
    manageUrl: header.slug ? `${site()}/s/${header.slug}` : null,
    note: header.phone ? `Need to change it? Call ${header.phone}.` : null,
  };
}
