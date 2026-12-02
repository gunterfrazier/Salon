"use server";

import { featureOff, getContext } from "@/lib/context";
import { appointmentCardBytes, giftCardBytes, receiptBytes } from "@/lib/print/documents";
import { cleanPayload, ONLINE_MS, pageFor, type JobKind } from "@/lib/print/jobs";
import { loadAppointmentCard, loadGiftCard, loadReceipt } from "@/lib/print/load";
import { createAdminClient } from "@/lib/supabase/admin";

type Fail = { ok: false; error: string };
const toB64 = (b: Uint8Array) => {
  let s = "";
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s);
};

async function staff() {
  const ctx = await getContext();
  if (featureOff(ctx, "printing")) return null;
  // Anyone who sells, checks out, books or manages stock may print.
  return ["sell", "checkout", "booking.manage", "inventory.manage"].some((p) => ctx.can(p as never)) ? ctx : null;
}

/** Receipt-printer bytes for a slip (base64), at 58 or 80 mm. */
export async function slipBytes(kind: JobKind, raw: unknown, width: 58 | 80, opts: { drawer?: boolean } = {}): Promise<{ ok: true; bytes: string } | Fail> {
  const ctx = await staff();
  if (!ctx) return { ok: false, error: "Your role can't print." };
  const p = cleanPayload(kind, raw);
  if (!p) return { ok: false, error: "Nothing to print." };
  const db = createAdminClient();
  const w = width === 58 ? 58 : 80;
  if (p.kind === "receipt") {
    const d = await loadReceipt(db, ctx.business, p);
    return d ? { ok: true, bytes: toB64(receiptBytes(d, w, opts)) } : { ok: false, error: "Receipt not found." };
  }
  if (p.kind === "gift_card") {
    const d = await loadGiftCard(db, ctx.business, p.card);
    return d ? { ok: true, bytes: toB64(giftCardBytes(d, w)) } : { ok: false, error: "Gift card not found." };
  }
  if (p.kind === "appointment_card") {
    const d = await loadAppointmentCard(db, ctx.business, p.appointment);
    return d ? { ok: true, bytes: toB64(appointmentCardBytes(d, w)) } : { ok: false, error: "Appointment not found." };
  }
  return { ok: false, error: "Labels print as a page." };
}

/** Print stations at this salon that checked in recently. */
export async function onlineStations(): Promise<{ id: string; name: string; receipt: boolean; page: boolean }[]> {
  const ctx = await staff();
  if (!ctx) return [];
  const { data } = await createAdminClient().from("print_stations").select("id,name,receipt_printer,page_printer,last_seen_at")
    .eq("business_id", ctx.business.id).gte("last_seen_at", new Date(Date.now() - ONLINE_MS).toISOString()).order("name");
  return (data ?? []).map((s) => ({ id: s.id as string, name: s.name as string, receipt: !!s.receipt_printer, page: !!s.page_printer }));
}

/** Send something to print on another device (a station), or to whichever station is free. */
export async function sendToStation(kind: JobKind, raw: unknown, stationId: string | null, copies = 1): Promise<{ ok: true; message: string } | Fail> {
  const ctx = await staff();
  if (!ctx) return { ok: false, error: "Your role can't print." };
  const p = cleanPayload(kind, raw);
  if (!p) return { ok: false, error: "Nothing to print." };
  const db = createAdminClient();
  const stations = await onlineStations();
  const target = stationId ? stations.find((s) => s.id === stationId) : null;
  if (stationId && !target) return { ok: false, error: "That printer isn't online. Open the Printers page on its device." };
  if (!stations.length) return { ok: false, error: "No print station is online. Open the Printers page on the device next to the printer and turn on “Print jobs from other devices”." };
  const { error } = await db.from("print_jobs").insert({
    business_id: ctx.business.id, station_id: target?.id ?? null, kind, payload: p, copies: Math.max(1, Math.min(20, Math.floor(copies) || 1)), requested_by: ctx.staff.id,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true, message: `Sent to ${target?.name ?? "the printer"}.` };
}

/** A device becomes (or stays) a print station: returns its id. */
export async function stationCheckIn(input: { id: string | null; name: string; receipt: boolean; page: boolean }): Promise<{ ok: true; id: string } | Fail> {
  const ctx = await staff();
  if (!ctx) return { ok: false, error: "Your role can't print." };
  const name = String(input.name ?? "").replace(/\s+/g, " ").trim().slice(0, 60) || "Front desk";
  const db = createAdminClient();
  const row = { name, receipt_printer: !!input.receipt, page_printer: !!input.page, last_seen_at: new Date().toISOString() };
  if (input.id) {
    const { data } = await db.from("print_stations").update(row).eq("business_id", ctx.business.id).eq("id", input.id).select("id");
    if (data?.length) return { ok: true, id: input.id };
  }
  const { data, error } = await db.from("print_stations").insert({ ...row, business_id: ctx.business.id }).select("id").single();
  return error ? { ok: false, error: error.message } : { ok: true, id: data.id as string };
}

/** The next job for this station, with what it needs to print it. */
export async function claimJob(stationId: string, receipt: boolean, page: boolean): Promise<{ ok: true; job: { id: string; kind: JobKind; payload: unknown; copies: number; page: string } | null } | Fail> {
  const ctx = await staff();
  if (!ctx) return { ok: false, error: "Your role can't print." };
  const { data, error } = await createAdminClient().rpc("claim_print_job", { p_business: ctx.business.id, p_station: stationId, p_receipt: receipt, p_page: page });
  if (error) return { ok: false, error: error.message };
  const j = (data as { id: string; kind: JobKind; payload: unknown; copies: number }[] | null)?.[0];
  if (!j) return { ok: true, job: null };
  const p = cleanPayload(j.kind, j.payload);
  if (!p) {
    await finishJob(j.id, false, "Couldn't read this job.");
    return { ok: true, job: null };
  }
  return { ok: true, job: { id: j.id, kind: j.kind, payload: p, copies: j.copies, page: pageFor(p) } };
}

export async function finishJob(id: string, ok: boolean, error?: string): Promise<void> {
  const ctx = await staff();
  if (!ctx) return;
  await createAdminClient().from("print_jobs").update(ok ? { status: "printed", printed_at: new Date().toISOString(), error: null } : { status: "failed", error: (error ?? "Failed").slice(0, 300) })
    .eq("business_id", ctx.business.id).eq("id", id);
}

/** Recent jobs, for the Printers page. */
export async function recentJobs(): Promise<{ id: string; kind: string; status: string; error: string | null; at: string }[]> {
  const ctx = await staff();
  if (!ctx) return [];
  const { data } = await createAdminClient().from("print_jobs").select("id,kind,status,error,created_at").eq("business_id", ctx.business.id).order("created_at", { ascending: false }).limit(15);
  return (data ?? []).map((j) => ({ id: j.id as string, kind: j.kind as string, status: j.status as string, error: j.error as string | null, at: j.created_at as string }));
}
