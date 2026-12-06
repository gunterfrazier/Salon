"use server";

import { revalidatePath } from "next/cache";
import { audit, hqActor } from "@/lib/hq/auth";
import { buildStatements, storeShare } from "@/lib/hairvana/store";
import { configuredSender } from "@/lib/notify/provider";
import { createAdminClient } from "@/lib/supabase/admin";
import { todayIn } from "@/lib/time/zone";

type Result = { ok: true; note?: string } | { ok: false; error: string };
const NOPE = { ok: false as const, error: "Your role doesn't include payouts." };
const ZONE = process.env.HQ_TIMEZONE ?? "America/Chicago";
const money = (c: number) => `$${(c / 100).toFixed(2)}`;

/** Makes this month's statements: shares now due, minus shares already paid on sales since refunded. */
export async function makeStatements(): Promise<Result> {
  const me = await hqActor(["finance"]);
  if (!me) return NOPE;
  const db = createAdminClient();
  const today = todayIn(ZONE);
  const { data } = await db.from("hv_orders").select("id,business_id,status,payment_status,payable_on,payout_id,refund_payout_id,share_cents,subtotal_cents,shipping_cents,wholesale_cents,freight_cents,label_cost_cents").eq("channel", "store").or("payout_id.is.null,refund_payout_id.is.null").neq("status", "awaiting_payment").limit(5000);
  type O = { id: string; business_id: string; status: string; payment_status: string; payable_on: string | null; payout_id: string | null; refund_payout_id: string | null; share_cents: number | null; subtotal_cents: number; shipping_cents: number; wholesale_cents: number | null; freight_cents: number | null; label_cost_cents: number | null };
  const rows = (data ?? []) as O[];
  const shareOf = (o: O) => o.share_cents ?? storeShare({ subtotal: o.subtotal_cents, shipping: o.shipping_cents, wholesale: o.wholesale_cents ?? 0, freight: o.freight_cents ?? o.label_cost_cents ?? 0 });
  const plan = buildStatements(rows.map((o) => ({ ...o, share: shareOf(o) })), today);
  let made = 0;
  for (const [biz, s] of plan) {
    if (!s.add.length && !s.clawback.length) continue;
    const { data: p, error } = await db.from("hv_payouts").insert({ business_id: biz, amount_cents: s.amount, period_end: today, by_name: me.name }).select("id").single();
    if (error || !p) continue;
    for (const id of s.add) {
      const o = rows.find((r) => r.id === id)!;
      await db.from("hv_orders").update({ payout_id: p.id, share_cents: shareOf(o) }).eq("id", id).is("payout_id", null);
    }
    if (s.clawback.length) await db.from("hv_orders").update({ refund_payout_id: p.id }).in("id", s.clawback).is("refund_payout_id", null);
    made++;
  }
  await audit(me, "payouts.make", null, { made });
  revalidatePath("/hq/payouts");
  return { ok: true, note: made ? `Made ${made} statement${made === 1 ? "" : "s"}.` : "Nothing is due yet." };
}

/** Records that a statement was paid (ACH, check, or as supply credit), and tells the salon. */
export async function payStatement(id: string, method: "ach" | "check" | "credit" | "other", reference: string): Promise<Result> {
  const me = await hqActor(["finance"]);
  if (!me) return NOPE;
  if (!["ach", "check", "credit", "other"].includes(method)) return { ok: false, error: "Pick how it was paid." };
  const db = createAdminClient();
  const { data: p } = await db.from("hv_payouts").select("id,number,business_id,amount_cents,status").eq("id", id).maybeSingle();
  if (!p || p.status !== "open") return { ok: false, error: "This statement isn't open." };
  if (p.amount_cents < 0 && method !== "other") return { ok: false, error: "This statement is negative (refunds). Record how it was settled under Other." };
  const ref = String(reference ?? "").trim().slice(0, 80);
  const { data: moved } = await db.from("hv_payouts").update({ status: "paid", method, reference: ref, paid_at: new Date().toISOString(), by_name: me.name }).eq("id", id).eq("status", "open").select("id");
  if (!moved?.length) return { ok: false, error: "Someone else just updated this statement." };
  if (method === "credit" && p.amount_cents > 0) await db.from("hv_credits").insert({ business_id: p.business_id, change_cents: p.amount_cents, reason: `Store sales statement #${p.number}`, by_name: me.name });
  await audit(me, "payouts.pay", { type: "hv_payout", id }, { method, ref });
  const send = configuredSender().email;
  if (send) {
    const { data: owners } = await db.from("staff").select("email").eq("business_id", p.business_id).eq("role", "owner").eq("active", true);
    for (const o of owners ?? []) {
      if (!o.email) continue;
      try { await send(o.email as string, `Hairvana statement #${p.number}: ${money(p.amount_cents)} paid`, `Your share of Hairvana sales in your online shop, ${money(p.amount_cents)}, was ${method === "credit" ? "added to your Hairvana supply account as credit" : method === "ach" ? "sent by ACH" : method === "check" ? "sent by check" : "settled"}${ref ? ` (${ref})` : ""}.\n\nSee the details: ${process.env.SITE_URL ?? "https://chairvana.app"}/app/settings/store/hairvana`, { fromName: "Hairvana" }); } catch { /* recorded either way */ }
    }
  }
  revalidatePath(`/hq/payouts/${id}`);
  revalidatePath("/hq/payouts");
  return { ok: true };
}

/** Undoes an open statement: its sales go back to waiting for the next one. */
export async function voidStatement(id: string): Promise<Result> {
  const me = await hqActor(["finance"]);
  if (!me) return NOPE;
  const db = createAdminClient();
  const { data: moved } = await db.from("hv_payouts").update({ status: "void" }).eq("id", id).eq("status", "open").select("id");
  if (!moved?.length) return { ok: false, error: "Only open statements can be undone." };
  await db.from("hv_orders").update({ payout_id: null, share_cents: null }).eq("payout_id", id);
  await db.from("hv_orders").update({ refund_payout_id: null }).eq("refund_payout_id", id);
  await audit(me, "payouts.void", { type: "hv_payout", id }, {});
  revalidatePath("/hq/payouts");
  return { ok: true };
}
