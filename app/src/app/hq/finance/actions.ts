"use server";

import { revalidatePath } from "next/cache";
import { audit, hqActor } from "@/lib/hq/auth";
import { money as parseMoney } from "@/lib/hairvana/catalog";
import { aging, BUCKETS, open } from "@/lib/hairvana/finance";
import { openInvoices, pointsBalance, recordSalonPayment } from "@/lib/hairvana/finance-server";
import { configuredSender } from "@/lib/notify/provider";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIn } from "@/lib/time/zone";

type Result = { ok: true; note?: string } | { ok: false; error: string };
const NOPE = { ok: false as const, error: "Your role doesn't include finance." };
const ZONE = process.env.HQ_TIMEZONE ?? "America/Chicago";
const UUID = /^[0-9a-f-]{36}$/i;
const usd = (c: number) => `$${(c / 100).toFixed(2)}`;

export async function recordPayment(businessId: string, input: { amount: string; method: string; reference: string; receivedOn: string; note: string }): Promise<Result> {
  const me = await hqActor(["finance"]);
  if (!me) return NOPE;
  if (!UUID.test(businessId)) return { ok: false, error: "Salon not found." };
  const amount = parseMoney(input.amount);
  if (amount === "invalid" || !amount) return { ok: false, error: "Enter the amount received." };
  if (!["check", "ach", "card", "cash", "other"].includes(input.method)) return { ok: false, error: "Pick how they paid." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.receivedOn) || input.receivedOn > todayIn(ZONE)) return { ok: false, error: "Check the date received." };
  try {
    const r = await recordSalonPayment(createAdminClient(), businessId, { amount, method: input.method, reference: String(input.reference ?? "").trim().slice(0, 60), receivedOn: input.receivedOn, note: String(input.note ?? "").trim().slice(0, 300) }, me.name);
    await audit(me, "finance.payment", { type: "business", id: businessId }, { amount, method: input.method });
    revalidatePath(`/hq/finance/statement/${businessId}`);
    return { ok: true, note: `Payment #${r.number} applied to ${r.applied} invoice${r.applied === 1 ? "" : "s"}${r.left ? `; ${usd(r.left)} left over went on their account as credit` : ""}.` };
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : "Couldn't save." }; }
}

/** The statement email: open invoices, aging, and where to pay. */
async function sendStatement(db: ReturnType<typeof createAdminClient>, businessId: string, today: string): Promise<boolean> {
  const send = configuredSender().email;
  if (!send) return false;
  const [inv, { data: b }, { data: acct }, { data: owners }] = await Promise.all([
    openInvoices(db, businessId),
    db.from("businesses").select("name").eq("id", businessId).single(),
    db.from("hv_accounts").select("statement_email,terms").eq("business_id", businessId).maybeSingle(),
    db.from("staff").select("email").eq("business_id", businessId).eq("role", "owner").eq("active", true),
  ]);
  if (!inv.length) return false;
  const to = acct?.statement_email ? [acct.statement_email as string] : (owners ?? []).map((o) => o.email as string).filter(Boolean);
  if (!to.length) return false;
  const a = aging(inv, today);
  const total = a.reduce((x, y) => x + y, 0);
  const body = [
    `Statement for ${b?.name ?? "your salon"} as of ${today}`, "",
    ...inv.map((i) => `Order #${i.number}  ${i.created_at.slice(0, 10)}  due ${i.due_on ?? "now"}  ${usd(open(i))}${i.paid ? ` (of ${usd(i.total)})` : ""}`), "",
    ...BUCKETS.map((l, k) => `${l}: ${usd(a[k])}`), `Total due: ${usd(total)}`, "",
    `Pay by check or ACH, or see your account: ${process.env.SITE_URL ?? "https://chairvana.app"}/app/supplies/account`,
    "Questions? Reply to this email.",
  ].join("\n");
  let sent = false;
  for (const e of to) { try { await send(e, `Hairvana statement: ${usd(total)} due`, body, { fromName: "Hairvana" }); sent = true; } catch { /* next */ } }
  if (sent) await db.from("hv_accounts").upsert({ business_id: businessId, last_statement_at: new Date().toISOString() }, { onConflict: "business_id" });
  return sent;
}

export async function emailStatement(businessId: string): Promise<Result> {
  const me = await hqActor(["finance"]);
  if (!me) return NOPE;
  if (!UUID.test(businessId)) return { ok: false, error: "Salon not found." };
  const ok = await sendStatement(createAdminClient(), businessId, todayIn(ZONE));
  await audit(me, "finance.statement", { type: "business", id: businessId }, { ok });
  return ok ? { ok: true, note: "Statement sent." } : { ok: false, error: "Nothing to send (no balance, no email on file, or email isn't set up)." };
}

export async function emailAllStatements(): Promise<Result> {
  const me = await hqActor(["finance"]);
  if (!me) return NOPE;
  const db = createAdminClient();
  const ids = [...new Set((await openInvoices(db)).map((i) => i.business_id))];
  let n = 0;
  for (const id of ids) if (await sendStatement(db, id, todayIn(ZONE))) n++;
  await audit(me, "finance.statements_all", null, { sent: n, of: ids.length });
  return { ok: true, note: `Sent ${n} of ${ids.length} statements.` };
}

export async function setStatementEmail(businessId: string, email: string): Promise<Result> {
  const me = await hqActor(["finance"]);
  if (!me) return NOPE;
  const e = email.trim().toLowerCase();
  if (e && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return { ok: false, error: "Check the email." };
  await createAdminClient().from("hv_accounts").upsert({ business_id: businessId, statement_email: e || null }, { onConflict: "business_id" });
  revalidatePath(`/hq/finance/statement/${businessId}`);
  return { ok: true, note: "Saved." };
}

export async function saveLoyalty(v: { on: boolean; perDollar: number; redeemPoints: number; redeemDollars: string }): Promise<Result> {
  const me = await hqActor(["finance"]);
  if (!me) return NOPE;
  const per = Math.round(v.perDollar), pts = Math.round(v.redeemPoints), cents = parseMoney(v.redeemDollars);
  if (!(per >= 0 && per <= 100) || !(pts > 0 && pts <= 1_000_000) || cents === "invalid" || !cents) return { ok: false, error: "Check the numbers." };
  await createAdminClient().from("hv_settings").upsert({ id: true, loyalty_on: !!v.on, loyalty_points_per_dollar: per, loyalty_redeem_points: pts, loyalty_redeem_cents: cents });
  await audit(me, "finance.loyalty", null, { ...v });
  revalidatePath("/hq/finance/loyalty");
  return { ok: true, note: "Saved." };
}

export async function adjustPoints(businessId: string, change: number, reason: string): Promise<Result> {
  const me = await hqActor(["finance"]);
  if (!me) return NOPE;
  const n = Math.round(change);
  const why = reason.trim().slice(0, 200);
  if (!UUID.test(businessId) || !n || Math.abs(n) > 1_000_000) return { ok: false, error: "Enter the points to add or remove." };
  if (!why) return { ok: false, error: "Add a reason; the salon sees it." };
  const db = createAdminClient();
  if ((await pointsBalance(db, businessId)) + n < 0) return { ok: false, error: "They don't have that many points." };
  await db.from("hv_loyalty").insert({ business_id: businessId, change: n, reason: why, by_name: me.name });
  await audit(me, "finance.points", { type: "business", id: businessId }, { n, why });
  revalidatePath("/hq/finance/loyalty");
  return { ok: true, note: "Saved." };
}
