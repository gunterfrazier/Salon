"use server";

import { revalidatePath } from "next/cache";
import { audit, hqActor } from "@/lib/hq/auth";
import { buyLabel, getRates, labelsReady } from "@/lib/hairvana/easypost";
import { orderEvent } from "@/lib/hairvana/server";
import { parcelOz } from "@/lib/hairvana/warehouse";
import { configuredSender } from "@/lib/notify/provider";
import { createAdminClient } from "@/lib/supabase/admin";

type Result = { ok: true; note?: string } | { ok: false; error: string };
const NOPE = { ok: false as const, error: "Your role doesn't include returns." };
const site = () => process.env.SITE_URL ?? "https://chairvana.app";
const money = (c: number) => `$${(c / 100).toFixed(2)}`;

async function load(id: string) {
  const db = createAdminClient();
  const { data: r } = await db.from("hv_returns").select("id,number,status,send_back,credit_cents,business_id,order_id,requested_email,hv_orders(number,ship_to),businesses(name)").eq("id", id).maybeSingle();
  return { db, r };
}

async function tellSalon(to: string | null, number: number, orderId: string, subject: string, body: string) {
  const send = configuredSender().email;
  if (!send || !to) return;
  try { await send(to, `Hairvana return #${number}: ${subject}`, `${body}\n\nSee your order: ${site()}/app/supplies/orders/${orderId}`, { fromName: "Hairvana" }); } catch { /* the change stands */ }
}

async function addCredit(db: ReturnType<typeof createAdminClient>, r: { id: string; number: number; business_id: string; order_id: string }, cents: number, by: string) {
  if (cents <= 0) return;
  await db.from("hv_credits").insert({ business_id: r.business_id, change_cents: cents, reason: `Return #${r.number}`, return_id: r.id, order_id: r.order_id, by_name: by });
}

/**
 * Approves a return. Without a send-back, the credit goes on the account now and
 * it's done. With one, the salon gets a return label (if labels are set up) and
 * the credit goes on when it comes back.
 */
export async function approveReturn(id: string, input: { creditCents: number; sendBack: boolean; label: boolean; note: string }): Promise<Result> {
  const me = await hqActor(["orders", "warehouse"]);
  if (!me) return NOPE;
  const { db, r } = await load(id);
  if (!r || r.status !== "requested") return { ok: false, error: "This return was already handled." };
  const credit = Math.max(0, Math.min(10_000_000, Math.round(Number(input.creditCents) || 0)));
  const note = String(input.note ?? "").trim().slice(0, 500);
  const order = r.hv_orders as unknown as { number: number; ship_to: Record<string, string> | null };
  let label: { url: string; tracking: string } | null = null;
  let warn = "";
  if (input.sendBack && input.label) {
    if (!labelsReady()) warn = "Labels aren't set up, so no label was made. Email the salon one.";
    else {
      const [{ data: s }, { data: ls }] = await Promise.all([
        db.from("hv_settings").select("ship_from,box_oz").maybeSingle(),
        db.from("hv_return_lines").select("qty,hv_order_lines(hv_variants(weight_oz))").eq("return_id", id),
      ]);
      const from = order.ship_to;
      const to = s?.ship_from as Record<string, string> | null;
      if (!from || !to) warn = "Missing the salon's address or our ship-from address, so no label was made.";
      else {
        try {
          const oz = parcelOz((ls ?? []).map((l) => ({ qty: l.qty as number, weightOz: ((l.hv_order_lines as unknown as { hv_variants: { weight_oz: number | null } | null } | null)?.hv_variants?.weight_oz ?? null) })), (s?.box_oz as number) ?? 8);
          const { shipmentId, rates } = await getRates({ name: from.name, line1: from.line1, line2: from.line2, city: from.city, state: from.state, postal_code: from.postal_code }, { name: "Hairvana Returns", line1: to.line1, line2: to.line2, city: to.city, state: to.state, postal_code: to.postal_code, phone: to.phone }, oz, `RMA ${r.number}`);
          if (!rates.length) throw new Error("No rates.");
          const bought = await buyLabel(shipmentId, rates[0].id);
          label = { url: bought.labelUrl, tracking: bought.tracking };
        } catch (e) { warn = `Couldn't make a return label (${e instanceof Error ? e.message : "error"}).`; }
      }
    }
  }
  const done = !input.sendBack;
  const { data: moved } = await db.from("hv_returns").update({ status: done ? "closed" : "approved", send_back: !!input.sendBack, credit_cents: credit, hq_note: note, return_label_url: label?.url ?? null, return_tracking: label?.tracking ?? "", updated_at: new Date().toISOString() }).eq("id", id).eq("status", "requested").select("id");
  if (!moved?.length) return { ok: false, error: "Someone else just handled this return." };
  if (done) await addCredit(db, r, credit, me.name);
  await orderEvent(db, r.order_id, "return_approved", `Return #${r.number} approved${credit ? `, ${money(credit)} credit${done ? "" : " when it comes back"}` : ""}.`, me.name);
  await audit(me, "return.approve", { type: "hv_return", id }, { credit, sendBack: input.sendBack });
  await tellSalon(r.requested_email, r.number, r.order_id, "approved", [
    done ? (credit ? `We've put a ${money(credit)} credit on your Hairvana account. It comes off your next order automatically.` : "We've approved your return.") : `Please send the items back${label ? ` using this free label: ${label.url}` : ". We'll email you a return label shortly"}.${credit ? ` We'll add a ${money(credit)} credit as soon as it arrives.` : ""}`,
    note,
  ].filter(Boolean).join("\n\n"));
  revalidatePath(`/hq/returns/${id}`);
  return { ok: true, note: warn || undefined };
}

export async function rejectReturn(id: string, why: string): Promise<Result> {
  const me = await hqActor(["orders", "warehouse"]);
  if (!me) return NOPE;
  const note = String(why ?? "").trim().slice(0, 500);
  if (!note) return { ok: false, error: "Tell the salon why." };
  const { db, r } = await load(id);
  if (!r || r.status !== "requested") return { ok: false, error: "This return was already handled." };
  await db.from("hv_returns").update({ status: "rejected", hq_note: note, updated_at: new Date().toISOString() }).eq("id", id);
  await orderEvent(db, r.order_id, "return_rejected", `Return #${r.number} not approved.`, me.name);
  await audit(me, "return.reject", { type: "hv_return", id }, { note });
  await tellSalon(r.requested_email, r.number, r.order_id, "update", `We weren't able to approve this return.\n\n${note}\n\nQuestions? Reply here or open a help ticket in Chairvana.`);
  revalidatePath(`/hq/returns/${id}`);
  return { ok: true };
}

/** The items came back: each line goes back on the shelf, gets written off, or goes to the vendor. Then the credit goes on. */
export async function receiveReturn(id: string, outcomes: Record<string, "restock" | "write_off" | "to_vendor">, bin: string): Promise<Result> {
  const me = await hqActor(["orders", "warehouse"]);
  if (!me) return NOPE;
  const { db, r } = await load(id);
  if (!r || r.status !== "approved") return { ok: false, error: "This return isn't waiting to come back." };
  const { data: lines } = await db.from("hv_return_lines").select("id,qty,hv_order_lines(variant_id,sku)").eq("return_id", id);
  for (const l of lines ?? []) {
    const outcome = ["restock", "write_off", "to_vendor"].includes(outcomes[l.id]) ? outcomes[l.id] : "write_off";
    await db.from("hv_return_lines").update({ outcome }).eq("id", l.id);
    const v = (l.hv_order_lines as unknown as { variant_id: string | null } | null)?.variant_id;
    if (outcome === "restock" && v) {
      const { data: lot } = await db.from("hv_lots").insert({ variant_id: v, lot: `RMA${r.number}`, bin: String(bin ?? "").trim().slice(0, 30), on_hand: l.qty }).select("id").single();
      await db.from("hv_stock_moves").insert({ variant_id: v, lot_id: lot?.id ?? null, change: l.qty, reason: "return", order_id: r.order_id, note: `Return #${r.number}`, by_name: me.name });
    }
  }
  const { data: moved } = await db.from("hv_returns").update({ status: "received", updated_at: new Date().toISOString() }).eq("id", id).eq("status", "approved").select("id");
  if (!moved?.length) return { ok: false, error: "Someone else just handled this return." };
  await addCredit(db, r, r.credit_cents, me.name);
  await orderEvent(db, r.order_id, "return_received", `Return #${r.number} received${r.credit_cents ? `; ${money(r.credit_cents)} credit added` : ""}.`, me.name);
  await audit(me, "return.receive", { type: "hv_return", id }, { outcomes });
  if (r.credit_cents) await tellSalon(r.requested_email, r.number, r.order_id, "credit added", `We got your return. A ${money(r.credit_cents)} credit is on your Hairvana account and comes off your next order automatically.`);
  revalidatePath(`/hq/returns/${id}`);
  return { ok: true };
}
