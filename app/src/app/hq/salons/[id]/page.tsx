import Link from "next/link";
import { notFound } from "next/navigation";
import HqShell from "@/components/hq/HqShell";
import OpenSalonButton from "@/components/hq/OpenSalonButton";
import SalonPricing from "@/components/hq/SalonPricing";
import SupplyAccount from "@/components/hq/SupplyAccount";
import { dollars, fmt } from "@/lib/hairvana/catalog";
import { creditBalance, openBalance } from "@/lib/hairvana/server";
import { audit, requireHq } from "@/lib/hq/auth";
import { hasRole } from "@/lib/hq/roles";
import { healthFor } from "@/lib/hairvana/finance-server";
import { todayIn } from "@/lib/time/zone";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata = { title: "Salon" };
export const dynamic = "force-dynamic";

const ROLE: Record<string, string> = { owner: "Owner", manager: "Manager", stylist: "Stylist", renter: "Booth renter", front_desk: "Front desk" };
const when = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "—");
function since(days: number) {
  return new Date(Date.now() - days * 86_400_000).toISOString();
}

/** One salon at a glance: contacts, setup, use, devices, message problems and HQ actions on it. */
export default async function HqSalon({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireHq(["support", "finance", "orders"]);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = createAdminClient();
  const { data: b } = await db.from("businesses").select("id,name,slug,status,listed,kind,street,city,state,zip,phone,timezone,created_at,features,stripe_store_account_id,survey_settings").eq("id", id).maybeSingle();
  if (!b) notFound();
  const [health] = await healthFor(db, todayIn(process.env.HQ_TIMEZONE ?? "America/Chicago"), [id]);
  const [team, clients, appts, failed, failedList, kiosks, stations, onboarding, log] = await Promise.all([
    db.from("staff").select("id,display_name,role,email,phone,active,auth_user_id").eq("business_id", id).is("support_until", null).order("role").order("display_name"),
    db.from("clients").select("id", { count: "exact", head: true }).eq("business_id", id),
    db.from("appointments").select("id", { count: "exact", head: true }).eq("business_id", id).gte("start_at", since(30)),
    db.from("messages").select("id", { count: "exact", head: true }).eq("business_id", id).eq("status", "failed").gte("created_at", since(14)),
    db.from("messages").select("id,channel,template,error,created_at,to_address").eq("business_id", id).eq("status", "failed").order("created_at", { ascending: false }).limit(5),
    db.from("kiosk_devices").select("name,mode,last_seen_at,revoked_at").eq("business_id", id).is("revoked_at", null),
    db.from("print_stations").select("name,last_seen_at").eq("business_id", id),
    db.from("salon_onboarding").select("step,completed_at,launched_at").eq("business_id", id).maybeSingle(),
    db.from("hq_audit").select("action,email,at,detail").eq("target_id", id).neq("action", "salon.view").order("at", { ascending: false }).limit(15),
  ]);
  const { data: sessions } = await db.from("support_sessions").select("id,reason,started_at,expires_at,ended_at,hq_staff(name,email)").eq("business_id", id).order("started_at", { ascending: false }).limit(10);
  const canOpen = hasRole(staff.roles, ["support"]);
  const [{ data: tiers }, { data: acct }, { data: special }, { data: certs }, balance, credit] = await Promise.all([
    db.from("hv_price_tiers").select("id,name,discount_bp,is_default").order("discount_bp"),
    db.from("hv_accounts").select("tier_id,terms,credit_limit_cents,tax_rate_bp,on_hold,hold_note,local_delivery").eq("business_id", id).maybeSingle(),
    db.from("hv_salon_prices").select("price_cents,hv_variants(sku,size_label,hv_products(name))").eq("business_id", id),
    db.from("hv_tax_certs").select("id,state,cert_number,status,note,expires_on,created_at").eq("business_id", id).order("created_at", { ascending: false }),
    openBalance(db, id),
    creditBalance(db, id),
  ]);
  await audit(staff, "salon.view", { type: "business", id });
  const card = "rounded-2xl border border-line bg-surface p-4";
  const features = Array.isArray(b.features) ? (b.features as string[]) : Object.entries((b.features ?? {}) as Record<string, boolean>).filter(([, v]) => v).map(([k]) => k);
  return (
    <HqShell staff={staff} current="/hq/salons">
      <main className="mx-auto max-w-5xl space-y-5 px-4 py-6">
        <nav><Link href="/hq/salons" className="text-sm font-semibold underline">All salons</Link></nav>
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">{b.name}</h1>
            <p className="text-sm text-muted">{[b.street, b.city, b.state, b.zip].filter(Boolean).join(", ") || "No address"}{b.phone ? ` · ${b.phone}` : ""} · {b.kind === "solo" ? "Independent stylist" : "Salon"}</p>
          </div>
          <span className="flex gap-2 text-sm">
            <span className={`rounded-full px-3 py-1 font-semibold ${b.status === "approved" ? "bg-emerald-600/15" : "bg-amber-500/20"}`}>{b.status === "approved" ? "Live" : b.status === "suspended" ? "Suspended" : "Waiting for approval"}</span>
            {b.slug && <Link href={`https://chairvana.app/s/${b.slug}`} className="rounded-full border border-line px-3 py-1 font-semibold">Booking page</Link>}
          </span>
        </header>

        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className={card}><p className="text-sm text-muted">Clients</p><p className="mt-1 text-2xl font-semibold tabular-nums">{clients.count ?? 0}</p></div>
          <div className={card}><p className="text-sm text-muted">Appointments, 30 days</p><p className="mt-1 text-2xl font-semibold tabular-nums">{appts.count ?? 0}</p></div>
          <div className={card}><p className="text-sm text-muted">Failed messages, 14 days</p><p className="mt-1 text-2xl font-semibold tabular-nums">{failed.count ?? 0}</p></div>
          <div className={card}><p className="text-sm text-muted">Setup</p><p className="mt-1 text-lg font-semibold">{onboarding.data?.launched_at ? "Launched" : onboarding.data?.completed_at ? "Finished, not launched" : onboarding.data ? `On step: ${onboarding.data.step}` : "No setup record"}</p><p className="text-xs text-muted">Joined {when(b.created_at)}</p></div>
        </section>

        <SalonPricing
          businessId={b.id}
          canEdit={hasRole(staff.roles, ["catalog", "finance", "orders"])}
          tiers={(tiers ?? []).map((t) => ({ id: t.id as string, name: t.name as string, pct: (t.discount_bp as number) / 100, isDefault: !!t.is_default }))}
          tierId={(acct?.tier_id as string | null) ?? ""}
          prices={(special ?? []).map((x) => { const v = x.hv_variants as unknown as { sku: string; size_label: string; hv_products: { name: string } | null } | null; return { sku: v?.sku ?? "", price: ((x.price_cents as number) / 100).toFixed(2), name: [v?.hv_products?.name, v?.size_label].filter(Boolean).join(" ") }; })}
        />

        {health && (
          <section className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface p-4 text-sm">
            <span className={`rounded-full px-3 py-1 text-lg font-semibold tabular-nums ${health.band === "good" ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-100" : health.band === "watch" ? "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100" : "bg-red-100 text-red-900 dark:bg-red-900/40 dark:text-red-100"}`}>{health.score}</span>
            <span className="flex-1"><strong>Account health</strong><span className="block text-muted">{health.reasons.join(" · ") || "All good"}</span></span>
            {hasRole(staff.roles, ["finance"]) && <Link className="font-semibold underline" href={`/hq/finance/statement/${id}`}>Statement and payments</Link>}
          </section>
        )}
        <SupplyAccount
          businessId={b.id}
          canEdit={hasRole(staff.roles, ["finance", "orders"])}
          balance={fmt(balance)}
          credit={fmt(credit)}
          initial={{ terms: (acct?.terms as string) ?? "none", creditLimit: dollars((acct?.credit_limit_cents as number) ?? 0), taxRate: String(((acct?.tax_rate_bp as number) ?? 0) / 100), onHold: !!acct?.on_hold, holdNote: (acct?.hold_note as string) ?? "", localDelivery: !!acct?.local_delivery }}
          certs={(certs ?? []).map((c) => ({ id: c.id as string, state: c.state as string, number: c.cert_number as string, status: c.status as string, note: c.note as string, expiresOn: (c.expires_on as string) ?? "", created: new Date(c.created_at as string).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) }))}
        />

        <section className="space-y-2">
          <h2 className="font-semibold">Support access</h2>
          {canOpen && <OpenSalonButton businessId={b.id} />}
          {(sessions ?? []).length > 0 && (
            <ul className="divide-y divide-line rounded-2xl border border-line bg-surface text-sm">
              {(sessions ?? []).map((x) => {
                const who = x.hq_staff as unknown as { name: string; email: string } | null;
                return <li key={x.id} className="p-3">{who?.name || who?.email || "Employee"} <span className="text-muted">· {when(x.started_at)} · {x.ended_at ? `ended ${when(x.ended_at)}` : new Date(x.expires_at) > new Date() ? "open now" : "expired"}</span><span className="block text-xs text-muted">{x.reason}</span></li>;
              })}
            </ul>
          )}
        </section>

        <section className="space-y-2">
          <h2 className="font-semibold">Team</h2>
          <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
            {(team.data ?? []).map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                <span><span className="font-semibold">{t.display_name}</span> <span className="text-muted">· {ROLE[t.role as string] ?? t.role}{t.active ? "" : " · inactive"}{t.auth_user_id ? "" : " · hasn't signed in"}</span></span>
                <span className="text-muted">{[t.email, t.phone].filter(Boolean).map((x) => <a key={x} className="ml-3 underline" href={String(x).includes("@") ? `mailto:${x}` : `tel:${x}`}>{x}</a>)}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="grid gap-3 md:grid-cols-2">
          <div className={card}>
            <h2 className="font-semibold">Features and payments</h2>
            <p className="mt-1 text-sm">{features.length ? features.join(", ").replace(/_/g, " ") : "Default features"}</p>
            <p className="mt-2 text-sm text-muted">Online store payments: {b.stripe_store_account_id ? "Stripe connected" : "not connected"} · Client surveys: {(b.survey_settings as { enabled?: boolean } | null)?.enabled ? "on" : "off"} · Time zone: {b.timezone}</p>
          </div>
          <div className={card}>
            <h2 className="font-semibold">Devices</h2>
            {!(kiosks.data ?? []).length && !(stations.data ?? []).length ? <p className="mt-1 text-sm text-muted">No kiosks or print stations.</p> : (
              <ul className="mt-1 space-y-1 text-sm">
                {(kiosks.data ?? []).map((k, i) => <li key={`k${i}`}>{k.name} <span className="text-muted">· {k.mode} kiosk · seen {when(k.last_seen_at)}</span></li>)}
                {(stations.data ?? []).map((p, i) => <li key={`p${i}`}>{p.name} <span className="text-muted">· print station · seen {when(p.last_seen_at)}</span></li>)}
              </ul>
            )}
          </div>
        </section>

        <section className="space-y-2">
          <h2 className="font-semibold">Recent message problems</h2>
          {!(failedList.data ?? []).length ? <p className="text-sm text-muted">None in the last 14 days.</p> : (
            <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
              {(failedList.data ?? []).map((m) => <li key={m.id} className="p-3 text-sm"><span className="font-semibold">{m.channel === "sms" ? "Text" : "Email"}</span> · {m.template} · {when(m.created_at)}<span className="block text-xs text-muted">{m.error ?? "No reason given"}</span></li>)}
            </ul>
          )}
        </section>

        <section className="space-y-2">
          <h2 className="font-semibold">HQ activity on this salon</h2>
          {!(log.data ?? []).length ? <p className="text-sm text-muted">Nothing yet.</p> : (
            <ul className="divide-y divide-line rounded-2xl border border-line bg-surface text-sm">
              {(log.data ?? []).map((l, i) => <li key={i} className="p-3">{l.action.replace(/[._]/g, " ")} <span className="text-muted">· {l.email ?? "—"} · {when(l.at)}</span></li>)}
            </ul>
          )}
        </section>
      </main>
    </HqShell>
  );
}
