"use server";

import { revalidatePath } from "next/cache";
import { audit, hqActor } from "@/lib/hq/auth";
import { money } from "@/lib/hairvana/catalog";
import { buyLabel, getRates, labelsReady, type Rate } from "@/lib/hairvana/easypost";
import { orderEvent } from "@/lib/hairvana/server";
import { cleanLotInput, isGround, parcelOz } from "@/lib/hairvana/warehouse";
import { configuredSender } from "@/lib/notify/provider";
import { createAdminClient } from "@/lib/supabase/admin";

type Result = { ok: true; id?: string; note?: string } | { ok: false; error: string };
const NOPE = { ok: false as const, error: "Your role doesn't include the warehouse." };
const UUID = /^[0-9a-f-]{36}$/i;

export async function saveReorder(variantId: string, v: { point: string; qty: string; bin: string }): Promise<Result> {
  const me = await hqActor(["warehouse", "catalog"]);
  if (!me) return NOPE;
  const point = v.point.trim() === "" ? null : Math.round(Number(v.point));
  const qty = v.qty.trim() === "" ? null : Math.round(Number(v.qty));
  if ((point !== null && (!Number.isFinite(point) || point < 0)) || (qty !== null && (!Number.isFinite(qty) || qty < 1))) return { ok: false, error: "Use whole numbers: reorder at 0 or more, order 1 or more." };
  await createAdminClient().from("hv_variants").update({ reorder_point: point, reorder_qty: qty, default_bin: v.bin.trim().toUpperCase().slice(0, 20) }).eq("id", variantId);
  revalidatePath(`/hq/warehouse/${variantId}`);
  return { ok: true };
}

/** A count or correction on one lot (sets what's really on the shelf), or new stock found. */
export async function setLot(variantId: string, lotId: string | null, input: { qty: string; lot: string; expires: string; bin: string; reason: "count" | "adjust" | "damage"; note: string }): Promise<Result> {
  const me = await hqActor(["warehouse"]);
  if (!me) return NOPE;
  const c = cleanLotInput(input);
  if (!c) return { ok: false, error: "Enter how many are on the shelf." };
  const db = createAdminClient();
  if (lotId) {
    const { data: l } = await db.from("hv_lots").select("on_hand").eq("id", lotId).eq("variant_id", variantId).maybeSingle();
    if (!l) return { ok: false, error: "That lot wasn't found." };
    const change = c.qty - (l.on_hand as number);
    await db.from("hv_lots").update({ on_hand: c.qty, lot: c.lot, expires_on: c.expires, bin: c.bin }).eq("id", lotId);
    if (change) await db.from("hv_stock_moves").insert({ variant_id: variantId, lot_id: lotId, change, reason: input.reason, note: input.note.slice(0, 200), by_name: me.name });
  } else {
    if (!c.qty) return { ok: false, error: "Enter how many you found." };
    const { data: n } = await db.from("hv_lots").insert({ variant_id: variantId, on_hand: c.qty, lot: c.lot, expires_on: c.expires, bin: c.bin }).select("id").single();
    await db.from("hv_stock_moves").insert({ variant_id: variantId, lot_id: n?.id, change: c.qty, reason: "count", note: input.note.slice(0, 200) || "Stock added by count", by_name: me.name });
  }
  await audit(me, "stock.adjust", { type: "hv_variant", id: variantId }, { lotId, qty: c.qty, reason: input.reason });
  revalidatePath(`/hq/warehouse/${variantId}`);
  revalidatePath("/hq/warehouse");
  return { ok: true };
}

export async function createPo(vendorId: string, lines: { variantId: string; qty: number; cost: number }[]): Promise<Result> {
  const me = await hqActor(["warehouse", "catalog"]);
  if (!me) return NOPE;
  if (!UUID.test(vendorId)) return { ok: false, error: "Pick a vendor." };
  const db = createAdminClient();
  const { data: po, error } = await db.from("hv_pos").insert({ vendor_id: vendorId, created_by: me.id }).select("id,number").single();
  if (error || !po) return { ok: false, error: "Couldn't start the purchase order." };
  const clean = lines.filter((l) => UUID.test(l.variantId) && l.qty > 0).map((l) => ({ po_id: po.id, variant_id: l.variantId, qty: Math.round(l.qty), cost_cents: Math.max(0, Math.round(l.cost)) }));
  if (clean.length) await db.from("hv_po_lines").insert(clean);
  await audit(me, "po.create", { type: "hv_po", id: po.id }, { number: po.number, lines: clean.length });
  revalidatePath("/hq/warehouse/pos");
  return { ok: true, id: po.id };
}

/** Saves a draft PO's lines (by SKU), expected date and note. */
export async function savePo(id: string, v: { expected: string; note: string; lines: { sku: string; qty: string; cost: string }[] }): Promise<Result> {
  const me = await hqActor(["warehouse", "catalog"]);
  if (!me) return NOPE;
  const db = createAdminClient();
  const { data: po } = await db.from("hv_pos").select("status").eq("id", id).maybeSingle();
  if (po?.status !== "draft") return { ok: false, error: "Only a draft can be changed." };
  if (!Array.isArray(v.lines) || v.lines.length > 1000) return { ok: false, error: "Invalid purchase order lines." };
  const rows = v.lines.map((l) => ({ sku: l.sku.trim().toUpperCase(), qty: Number(l.qty), cost: money(l.cost) })).filter((l) => l.sku);
  if (rows.some((r) => !Number.isSafeInteger(r.qty) || r.qty < 1 || r.qty > 100000 || r.cost === "invalid" || (typeof r.cost === "number" && (!Number.isSafeInteger(r.cost) || r.cost > 2147483647)))) return { ok: false, error: "Each line needs a SKU, a quantity of 1 or more, and a cost." };
  if (new Set(rows.map(r => r.sku)).size !== rows.length) return { ok: false, error: "Each SKU may appear only once." };
  const { data: vs, error: lookupError } = rows.length ? await db.from("hv_variants").select("id,sku").in("sku", rows.map((r) => r.sku)) : { data: [], error: null };
  if (lookupError) return { ok: false, error: "Could not look up products." };
  const by = new Map((vs ?? []).map((x) => [x.sku as string, x.id as string]));
  const missing = rows.find((r) => !by.has(r.sku));
  if (missing) return { ok: false, error: `No product has SKU ${missing.sku}.` };
  const { error } = await db.rpc("hv_save_po_draft", { p_order: id, p_expected: /^\d{4}-\d{2}-\d{2}$/.test(v.expected) ? v.expected : null, p_note: v.note.trim().slice(0, 1000), p_rows: rows.map(r => ({ variant_id: by.get(r.sku)!, qty: r.qty, cost_cents: (r.cost as number | null) ?? 0 })) });
  if (error) return { ok: false, error: "Draft not saved. Reload the purchase order and check the lines." };
  revalidatePath(`/hq/warehouse/pos/${id}`);
  return { ok: true };
}

/** Emails the PO to the vendor and marks it sent. */
export async function sendPo(id: string): Promise<Result> {
  const me = await hqActor(["warehouse", "catalog"]);
  if (!me) return NOPE;
  const db = createAdminClient();
  const { data: po } = await db.from("hv_pos").select("id,number,status,expected_on,note,hv_vendors(name,email),hv_po_lines(qty,cost_cents,hv_variants(sku,size_label,hv_products(name)))").eq("id", id).maybeSingle();
  if (!po || po.status !== "draft") return { ok: false, error: "Only a draft can be sent." };
  const lines = po.hv_po_lines as unknown as { qty: number; cost_cents: number; hv_variants: { sku: string; size_label: string; hv_products: { name: string } | null } | null }[];
  if (!lines.length) return { ok: false, error: "Add at least one line." };
  const vendor = po.hv_vendors as unknown as { name: string; email: string } | null;
  const send = configuredSender().email;
  let note: string | undefined;
  if (vendor?.email && send) {
    const body = [`Purchase order #${po.number} from Hairvana`, po.expected_on ? `Needed by ${po.expected_on}` : "", "", ...lines.map((l) => `${l.qty} × ${l.hv_variants?.sku ?? ""}  ${l.hv_variants?.hv_products?.name ?? ""} ${l.hv_variants?.size_label ?? ""}  @ $${(l.cost_cents / 100).toFixed(2)}`), "", `Total: $${(lines.reduce((a, l) => a + l.qty * l.cost_cents, 0) / 100).toFixed(2)}`, po.note ? `\n${po.note}` : "", "", "Please confirm and send tracking when it ships."].filter((x) => x !== undefined).join("\n");
    try { await send(vendor.email, `Hairvana purchase order #${po.number}`, body, { fromName: "Hairvana" }); } catch { note = "Marked sent, but the email didn't go out. Send it to the vendor yourself."; }
  } else note = "Marked sent. The vendor has no order email, so send it to them yourself.";
  await db.from("hv_pos").update({ status: "sent", sent_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", id);
  await audit(me, "po.send", { type: "hv_po", id });
  revalidatePath(`/hq/warehouse/pos/${id}`);
  return { ok: true, note };
}

/** Receives what arrived: each row adds a lot (lot number, expiration, bin) and updates our cost. */
export async function receivePo(id: string, rows: { lineId: string; qty: string; lot: string; expires: string; bin: string }[]): Promise<Result> {
  const me = await hqActor(["warehouse"]);
  if (!me) return NOPE;
  const db = createAdminClient();
  const { data: po } = await db.from("hv_pos").select("id,status,hv_po_lines(id,variant_id,qty,cost_cents,received_qty)").eq("id", id).maybeSingle();
  if (!po || !["sent", "partial"].includes(po.status as string)) return { ok: false, error: "Only a sent purchase order can be received." };
  const lines = new Map((po.hv_po_lines as { id: string; variant_id: string; qty: number; cost_cents: number; received_qty: number }[]).map((l) => [l.id, l]));
  let count = 0;
  for (const r of rows) {
    const l = lines.get(r.lineId);
    const c = cleanLotInput(r);
    if (!l || !c || !c.qty) continue;
    const { data: lot } = await db.from("hv_lots").insert({ variant_id: l.variant_id, on_hand: c.qty, lot: c.lot, expires_on: c.expires, bin: c.bin }).select("id").single();
    await db.from("hv_stock_moves").insert({ variant_id: l.variant_id, lot_id: lot?.id, change: c.qty, reason: "receive", po_id: id, by_name: me.name });
    await db.from("hv_po_lines").update({ received_qty: l.received_qty + c.qty }).eq("id", l.id);
    if (l.cost_cents) await db.from("hv_variants").update({ cost_cents: l.cost_cents, ...(c.bin ? { default_bin: c.bin } : {}) }).eq("id", l.variant_id);
    l.received_qty += c.qty;
    count += c.qty;
  }
  if (!count) return { ok: false, error: "Enter how many arrived on at least one line." };
  const done = [...lines.values()].every((l) => l.received_qty >= l.qty);
  await db.from("hv_pos").update({ status: done ? "received" : "partial", received_at: done ? new Date().toISOString() : null, updated_at: new Date().toISOString() }).eq("id", id);
  await audit(me, "po.receive", { type: "hv_po", id }, { units: count });
  revalidatePath(`/hq/warehouse/pos/${id}`);
  revalidatePath("/hq/warehouse");
  return { ok: true, note: `Received ${count} unit${count === 1 ? "" : "s"}${done ? "; the order is complete" : ""}.` };
}

export async function cancelPo(id: string): Promise<Result> {
  const me = await hqActor(["warehouse", "catalog"]);
  if (!me) return NOPE;
  await createAdminClient().from("hv_pos").update({ status: "cancelled", updated_at: new Date().toISOString() }).eq("id", id).in("status", ["draft", "sent"]);
  await audit(me, "po.cancel", { type: "hv_po", id });
  revalidatePath(`/hq/warehouse/pos/${id}`);
  return { ok: true };
}

/** Live carrier rates for an order's package (ground only when an item must go by ground). */
export async function orderRates(orderId: string): Promise<{ ok: true; shipmentId: string; rates: Rate[]; groundOnly: boolean; ounces: number } | { ok: false; error: string }> {
  const me = await hqActor(["warehouse", "orders"]);
  if (!me) return NOPE;
  if (!labelsReady()) return { ok: false, error: "Shipping labels aren't connected yet (EasyPost key)." };
  const db = createAdminClient();
  const [{ data: o }, { data: s }] = await Promise.all([
    db.from("hv_orders").select("id,number,ship_to,fulfillment,hv_order_lines(qty,variant_id)").eq("id", orderId).maybeSingle(),
    db.from("hv_settings").select("ship_from,box_oz").maybeSingle(),
  ]);
  if (!o || o.fulfillment !== "ship" || !o.ship_to) return { ok: false, error: "This order isn't being shipped." };
  if (!s?.ship_from) return { ok: false, error: "Add the ship-from address under Orders → Shipping and pickup." };
  const lines = o.hv_order_lines as { qty: number; variant_id: string | null }[];
  const { data: vs } = await db.from("hv_variants").select("id,weight_oz,hv_products(hazmat)").in("id", lines.map((l) => l.variant_id).filter(Boolean) as string[]);
  const w = new Map((vs ?? []).map((v) => [v.id as string, v]));
  const groundOnly = (vs ?? []).some((v) => (v.hv_products as unknown as { hazmat: string } | null)?.hazmat === "ground_only");
  const ounces = parcelOz(lines.map((l) => ({ qty: l.qty, weightOz: l.variant_id && w.get(l.variant_id)?.weight_oz != null ? Number(w.get(l.variant_id)!.weight_oz) : null })), s.box_oz ?? 8);
  try {
    const r = await getRates(s.ship_from as never, o.ship_to as never, ounces, `Hairvana #${o.number}`);
    return { ok: true, shipmentId: r.shipmentId, rates: groundOnly ? r.rates.filter((x) => isGround(x.carrier, x.service)) : r.rates, groundOnly, ounces };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** Buys the label, then marks the order shipped with its tracking (stock comes out of the warehouse). */
export async function buyOrderLabel(orderId: string, shipmentId: string, rateId: string): Promise<Result> {
  const me = await hqActor(["warehouse", "orders"]);
  if (!me) return NOPE;
  const db = createAdminClient();
  const { data: o } = await db.from("hv_orders").select("status,label_url").eq("id", orderId).maybeSingle();
  if (!o || o.status !== "processing") return { ok: false, error: "Start packing the order first." };
  if (o.label_url) return { ok: false, error: "This order already has a label." };
  try {
    const l = await buyLabel(shipmentId, rateId);
    await db.from("hv_orders").update({ label_url: l.labelUrl, label_cost_cents: l.cents, shipment_id: shipmentId }).eq("id", orderId);
    await orderEvent(db, orderId, "label", `Label bought: ${l.carrier} $${(l.cents / 100).toFixed(2)}.`, me.name);
    const { advanceOrder } = await import("../orders/actions");
    const r = await advanceOrder(orderId, "shipped", { carrier: l.carrier, tracking: l.tracking });
    return r.ok ? { ok: true, note: "Label bought and the order is marked shipped." } : r;
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** Emails every salon that received a lot (a recall or a product notice). */
export async function lotNotice(lotCode: string, message: string): Promise<Result> {
  const me = await hqActor(["warehouse", "orders"]);
  if (!me) return NOPE;
  const text = message.trim().slice(0, 3000);
  if (text.length < 10) return { ok: false, error: "Write the notice first." };
  const db = createAdminClient();
  const { data: lots } = await db.from("hv_lots").select("id").eq("lot", lotCode.trim());
  if (!lots?.length) return { ok: false, error: "No stock has that lot number." };
  const { data: moves } = await db.from("hv_stock_moves").select("hv_orders(business_id,placed_by_email)").in("lot_id", lots.map((l) => l.id)).eq("reason", "ship");
  const salons = new Map<string, Set<string>>();
  for (const m of moves ?? []) {
    const o = m.hv_orders as unknown as { business_id: string; placed_by_email: string | null } | null;
    if (!o) continue;
    const set = salons.get(o.business_id) ?? new Set<string>();
    if (o.placed_by_email) set.add(o.placed_by_email);
    salons.set(o.business_id, set);
  }
  if (!salons.size) return { ok: false, error: "No salon has received that lot yet." };
  const { data: owners } = await db.from("staff").select("business_id,email").in("business_id", [...salons.keys()]).eq("role", "owner").eq("active", true).is("support_until", null).not("email", "is", null);
  for (const o of owners ?? []) salons.get(o.business_id as string)?.add(o.email as string);
  const send = configuredSender().email;
  let sent = 0;
  if (send) for (const set of salons.values()) for (const to of set) { try { await send(to, `Important product notice from Hairvana (lot ${lotCode.trim()})`, text, { fromName: "Hairvana" }); sent++; } catch { /* keep going */ } }
  await audit(me, "lot.notice", { type: "lot", id: lotCode.trim() }, { salons: salons.size, emails: sent });
  return { ok: true, note: `Sent to ${sent} people at ${salons.size} salon${salons.size === 1 ? "" : "s"}.` };
}
