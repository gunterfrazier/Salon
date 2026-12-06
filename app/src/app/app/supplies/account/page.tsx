import { StaffShell } from "@/components/StaffShell";
import { requirePermission } from "@/lib/context";
import { fmt } from "@/lib/hairvana/catalog";
import { loadAccount, openBalance } from "@/lib/hairvana/server";
import { createAdminClient } from "@/lib/supabase/admin";
import SuppliesNav from "../SuppliesNav";
import ResaleCertForm from "./ResaleCertForm";

export const metadata = { title: "Supply account" };
export const dynamic = "force-dynamic";

const TERMS: Record<string, string> = { none: "Pay as you order", net15: "Net 15", net30: "Net 30" };

export default async function SupplyAccount() {
  const ctx = await requirePermission("inventory.order");
  const db = createAdminClient();
  const [acct, bal, { data: certs }, { data: ledger }] = await Promise.all([loadAccount(db, ctx.business.id), openBalance(db, ctx.business.id), db.from("hv_tax_certs").select("id,state,cert_number,status,note,expires_on,created_at").eq("business_id", ctx.business.id).order("created_at", { ascending: false }), db.from("hv_credits").select("id,change_cents,reason,at").eq("business_id", ctx.business.id).order("at", { ascending: false }).limit(20)]);
  const card = "rounded-2xl border border-line bg-surface p-4";
  return (
    <StaffShell current="/app/supplies">
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-5">
        <h1 className="text-2xl font-semibold">Supply account</h1>
        <SuppliesNav current="/app/supplies/account" />
        <section className="grid gap-3 sm:grid-cols-3">
          <div className={card}><p className="text-sm text-muted">Pricing</p><p className="mt-1 font-semibold">{acct.tierName}{acct.tierBp ? ` · ${acct.tierBp / 100}% off` : ""}</p></div>
          <div className={card}><p className="text-sm text-muted">Terms</p><p className="mt-1 font-semibold">{TERMS[acct.terms]}{acct.onHold ? " · on hold" : ""}</p></div>
          <div className={card}><p className="text-sm text-muted">Owed on account</p><p className="mt-1 font-semibold tabular-nums">{fmt(bal)}</p>{acct.terms !== "none" && <p className="text-xs text-muted">{fmt(Math.max(0, acct.creditLimitCents - bal))} of {fmt(acct.creditLimitCents)} available</p>}</div>
        </section>
        {(acct.creditCents || ledger?.length) ? (
          <section className={card}>
            <h2 className="font-semibold">Credit: <span className="tabular-nums">{fmt(acct.creditCents ?? 0)}</span></h2>
            <p className="text-xs text-muted">Credit from returns comes off your next order automatically{acct.route ? `. Local deliveries: ${acct.route.name}` : ""}.</p>
            <ul className="mt-2 divide-y divide-line text-sm">{(ledger ?? []).map((l) => <li key={l.id} className="flex justify-between py-1.5"><span>{l.reason}<span className="block text-xs text-muted">{new Date(l.at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</span></span><span className="tabular-nums">{l.change_cents > 0 ? "+" : "−"}{fmt(Math.abs(l.change_cents))}</span></li>)}</ul>
          </section>
        ) : null}
        <section className={`${card} space-y-3`}>
          <div>
            <h2 className="font-semibold">Resale certificate</h2>
            <p className="text-sm text-muted">Buying retail products to resell? Upload your state sales-tax resale or exemption certificate. Once Hairvana approves it, retail-for-resale items aren&rsquo;t charged sales tax. Back-bar supplies you use in services stay taxable. {acct.resaleExempt ? <strong className="text-foreground">You&rsquo;re approved.</strong> : null}</p>
          </div>
          {(certs ?? []).length > 0 && (
            <ul className="divide-y divide-line rounded-xl border border-line text-sm">
              {(certs ?? []).map((c) => <li key={c.id} className="p-3">{c.state}{c.cert_number ? ` #${c.cert_number}` : ""} · <strong className={c.status === "approved" ? "text-emerald-700 dark:text-emerald-300" : c.status === "rejected" ? "text-red-700 dark:text-red-300" : ""}>{c.status === "pending" ? "Being reviewed" : c.status === "approved" ? `Approved${c.expires_on ? ` until ${c.expires_on}` : ""}` : "Not accepted"}</strong>{c.note && <span className="block text-xs text-muted">{c.note}</span>}</li>)}
            </ul>
          )}
          <ResaleCertForm />
        </section>
      </main>
    </StaffShell>
  );
}
