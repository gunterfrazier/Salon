"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { audit, hqActor } from "@/lib/hq/auth";
import { money } from "@/lib/hairvana/catalog";
import { cleanAddress } from "@/lib/hairvana/orders";
import { moveOrder, vendorTokenHash } from "@/lib/hairvana/order-flow";
import { awardPoints, revokePoints } from "@/lib/hairvana/finance-server";
import { configuredSender } from "@/lib/notify/provider";
import { creditBalance, orderEvent } from "@/lib/hairvana/server";
import { createAdminClient } from "@/lib/supabase/admin";

type Result = { ok: true } | { ok: false; error: string };
const NOPE = { ok: false as const, error: "Your role doesn't include orders." };

/** Moves an order to its next step (with carrier and tracking when it ships). */
export async function advanceOrder(id: string, to: string, extra: { carrier?: string; tracking?: string; note?: string } = {}): Promise<Result> {
  const me = await hqActor(["orders", "warehouse"]);
  if (!me) return NOPE;
  const r = await moveOrder(createAdminClient(), id, to, me.name, extra);
  if (!r.ok) return r;
  await audit(me, "order.status", { type: "hv_order", id }, { to });
  revalidatePath(`/hq/orders/${id}`);
  revalidatePath("/hq/orders");
  return { ok: true };
}

/** Records payment for an order on account (check, ACH or card taken by phone), or a refund. */
export async function setOrderPayment(id: string, status: "paid" | "refunded", note: string): Promise<Result> {
  const me = await hqActor(["orders", "finance"]);
  if (!me) return NOPE;
  const db = createAdminClient();
  const now = new Date().toISOString();
  const { data: cur } = await db.from("hv_orders").select("total_cents").eq("id", id).maybeSingle();
  const { error } = await db.from("hv_orders").update({ payment_status: status, paid_at: status === "paid" ? now : undefined, paid_cents: status === "paid" ? cur?.total_cents ?? 0 : undefined, updated_at: now }).eq("id", id);
  if (error) return { ok: false, error: "Couldn't save." };
  if (status === "paid") await awardPoints(db, id); else await revokePoints(db, id, me.name);
  await orderEvent(db, id, status, note.trim().slice(0, 300) || (status === "paid" ? "Payment received." : "Refunded."), me.name);
  await audit(me, `order.${status}`, { type: "hv_order", id }, { note });
  revalidatePath(`/hq/orders/${id}`);
  return { ok: true };
}

export async function saveOrderNote(id: string, note: string): Promise<Result> {
  const me = await hqActor(["orders", "warehouse", "finance"]);
  if (!me) return NOPE;
  await createAdminClient().from("hv_orders").update({ hq_note: note.trim().slice(0, 2000), updated_at: new Date().toISOString() }).eq("id", id);
  revalidatePath(`/hq/orders/${id}`);
  return { ok: true };
}

export async function saveSupplySettings(v: { freeShipOver: string; flatShip: string; delivery: string; pickupAddress: string; pickupHours: string; orderEmail: string; shipFrom?: Record<string, string>; boxOz?: string; storeShip?: string; storeFreeOver?: string }): Promise<Result> {
  const me = await hqActor(["orders", "finance"]);
  if (!me) return NOPE;
  const a = money(v.freeShipOver), b = money(v.flatShip), c = money(v.delivery), d = money(v.storeShip ?? "7.95"), e = money(v.storeFreeOver ?? "75");
  if ([a, b, c, d, e].includes("invalid")) return { ok: false, error: "Check the dollar amounts." };
  const from = v.shipFrom && v.shipFrom.line1 ? cleanAddress(v.shipFrom) : null;
  if (v.shipFrom?.line1 && !from) return { ok: false, error: "Check the ship-from address (street, city, 2-letter state, ZIP)." };
  const box = Math.round(Number(v.boxOz ?? 8));
  const row = { ship_from: from ? { ...from, phone: (v.shipFrom?.phone ?? "").trim().slice(0, 20) } : null, box_oz: Number.isFinite(box) && box >= 0 ? box : 8, free_ship_over_cents: a ?? 0, flat_ship_cents: b ?? 0, delivery_cents: c ?? 0, store_ship_cents: (d as number | null) ?? 0, store_free_over_cents: (e as number | null) ?? 0, pickup_address: v.pickupAddress.trim().slice(0, 300), pickup_hours: v.pickupHours.trim().slice(0, 200), order_email: v.orderEmail.trim().slice(0, 200), updated_at: new Date().toISOString() };
  await createAdminClient().from("hv_settings").upsert({ id: true, ...row });
  await audit(me, "orders.settings", null, row);
  revalidatePath("/hq/orders/settings");
  return { ok: true };
}

/** A salon's supply account: terms, credit limit, tax rate, hold and local delivery. */
export async function saveSupplyAccount(businessId: string, v: { terms: string; creditLimit: string; taxRate: string; onHold: boolean; holdNote: string; localDelivery: boolean }): Promise<Result> {
  const me = await hqActor(["finance", "orders"]);
  if (!me) return NOPE;
  const credit = money(v.creditLimit);
  const tax = Number(v.taxRate || 0);
  if (credit === "invalid") return { ok: false, error: "Check the credit limit." };
  if (!Number.isFinite(tax) || tax < 0 || tax > 15) return { ok: false, error: "The tax rate should be 0 to 15%." };
  const row = { business_id: businessId, terms: ["net15", "net30"].includes(v.terms) ? v.terms : "none", credit_limit_cents: credit ?? 0, tax_rate_bp: Math.round(tax * 100), on_hold: v.onHold, hold_note: v.holdNote.trim().slice(0, 300), local_delivery: v.localDelivery, updated_at: new Date().toISOString() };
  const { error } = await createAdminClient().from("hv_accounts").upsert(row, { onConflict: "business_id" });
  if (error) return { ok: false, error: "Couldn't save." };
  await audit(me, "supply.account", { type: "business", id: businessId }, row);
  revalidatePath(`/hq/salons/${businessId}`);
  return { ok: true };
}

export async function reviewCert(id: string, status: "approved" | "rejected", note: string, expiresOn: string): Promise<Result> {
  const me = await hqActor(["finance", "orders"]);
  if (!me) return NOPE;
  const db = createAdminClient();
  const exp = /^\d{4}-\d{2}-\d{2}$/.test(expiresOn) ? expiresOn : null;
  const { data } = await db.from("hv_tax_certs").update({ status, note: note.trim().slice(0, 300), expires_on: exp, reviewed_by: me.id, reviewed_at: new Date().toISOString() }).eq("id", id).select("business_id").single();
  if (!data) return { ok: false, error: "Certificate not found." };
  await audit(me, `resale_cert.${status}`, { type: "business", id: data.business_id as string }, { cert: id });
  revalidatePath(`/hq/salons/${data.business_id}`);
  return { ok: true };
}

/** A short-lived link to view a private resale certificate. */
export async function certLink(id: string): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const me = await hqActor(["finance", "orders"]);
  if (!me) return NOPE;
  const db = createAdminClient();
  const { data } = await db.from("hv_tax_certs").select("path,business_id").eq("id", id).maybeSingle();
  if (!data) return { ok: false, error: "Not found." };
  const { data: s } = await db.storage.from("hairvana-private").createSignedUrl(data.path as string, 300);
  if (!s?.signedUrl) return { ok: false, error: "Couldn't open it." };
  await audit(me, "resale_cert.view", { type: "business", id: data.business_id as string }, { cert: id });
  return { ok: true, url: s.signedUrl };
}

/** Makes a fresh no-login link for a vendor's part of an order and emails it (the old link stops working). */
export async function resendVendorLink(shipmentId: string): Promise<{ ok: true; emailed: boolean; link: string } | { ok: false; error: string }> {
  const me = await hqActor(["orders", "warehouse"]);
  if (!me) return NOPE;
  const db = createAdminClient();
  const { data: s } = await db.from("hv_vendor_shipments").select("id,order_id,status,due_by,hv_vendors(name,email),hv_orders(number)").eq("id", shipmentId).maybeSingle();
  if (!s || s.status !== "sent") return { ok: false, error: "This part isn't waiting on the vendor." };
  const token = randomBytes(32).toString("hex");
  await db.from("hv_vendor_shipments").update({ token_hash: vendorTokenHash(token) }).eq("id", s.id);
  const link = `${process.env.SITE_URL ?? "https://chairvana.app"}/v/${token}`;
  const v = s.hv_vendors as unknown as { name: string; email: string } | null;
  const n = (s.hv_orders as unknown as { number: number } | null)?.number;
  const send = configuredSender().email;
  let emailed = false;
  if (send && v?.email) {
    try { await send(v.email, `Reminder: Hairvana drop-ship order #${n}`, `Please ship Hairvana order #${n}${s.due_by ? ` by ${s.due_by}` : ""}. The items, address and a box for the tracking number are here (no login needed):\n${link}\n\nThank you!`, { fromName: "Hairvana" }); emailed = true; } catch { /* shown below */ }
  }
  await orderEvent(db, s.order_id, "vendor_sent", `Resent the drop-ship link to ${v?.name ?? "the vendor"}.`, me.name);
  await audit(me, "order.vendor_link", { type: "hv_order", id: s.order_id }, {});
  return { ok: true, emailed, link };
}

/** A manual credit (goodwill) or correction on a salon's supply account. */
export async function adjustCredit(businessId: string, cents: number, reason: string): Promise<{ ok: true; balance: string } | { ok: false; error: string }> {
  const me = await hqActor(["orders", "finance"]);
  if (!me) return NOPE;
  const change = Math.round(Number(cents));
  const why = String(reason ?? "").trim().slice(0, 200);
  if (!/^[0-9a-f-]{36}$/i.test(businessId) || !change || Math.abs(change) > 10_000_00) return { ok: false, error: "Enter an amount (up to $10,000)." };
  if (!why) return { ok: false, error: "Add a reason; the salon sees it." };
  const db = createAdminClient();
  const now = await creditBalance(db, businessId);
  if (now + change < 0) return { ok: false, error: `They only have ${fmtMoney(now)} in credit.` };
  const { error } = await db.from("hv_credits").insert({ business_id: businessId, change_cents: change, reason: why, by_name: me.name });
  if (error) return { ok: false, error: "Couldn't save." };
  await audit(me, "credit.adjust", { type: "business", id: businessId }, { change, why });
  return { ok: true, balance: fmtMoney(now + change) };
}
const fmtMoney = (c: number) => `$${(c / 100).toFixed(2)}`;

/** The real freight on a store sale (when the label wasn't bought here, or to correct it). */
export async function setFreight(id: string, dollars: string): Promise<Result> {
  const me = await hqActor(["orders", "warehouse", "finance"]);
  if (!me) return NOPE;
  const c = money(dollars);
  if (c === "invalid") return { ok: false, error: "Check the amount." };
  const db = createAdminClient();
  const { data } = await db.from("hv_orders").update({ freight_cents: c, updated_at: new Date().toISOString() }).eq("id", id).eq("channel", "store").is("payout_id", null).select("id");
  if (!data?.length) return { ok: false, error: "This sale is already on a statement." };
  await audit(me, "order.freight", { type: "hv_order", id }, { cents: c });
  revalidatePath(`/hq/orders/${id}`);
  return { ok: true };
}
