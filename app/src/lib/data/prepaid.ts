import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { parseCardInput } from "../giftcards/card-input";

/** "abcd-2345 " → "ABCD2345" */
export const normalizeCode = (s: unknown) => (typeof s === "string" ? s.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12) : "");

export interface GiftCardInfo {
  id: string;
  code: string;
  /** A physical card's number (from its stripe, barcode or print). */
  cardNumber: string | null;
  balanceCents: number;
  initialCents: number;
  recipientName: string | null;
  expiresOn: string | null;
  usable: boolean;
  why: string | null;
}

/**
 * A gift card by its code, or a physical card by a swipe, scan or typed
 * number. Cards still in stock (not activated) aren't usable yet.
 */
export async function findGiftCard(db: SupabaseClient, businessId: string, input: string, today: string): Promise<GiftCardInfo | null> {
  const cols = "id,code,card_number,balance_cents,initial_cents,recipient_name,expires_on,status";
  const read = parseCardInput(input);
  let data: Record<string, unknown> | null = null;
  if (read.ok) ({ data } = await db.from("gift_cards").select(cols).eq("business_id", businessId).eq("card_number", read.number).maybeSingle());
  const c = normalizeCode(input);
  if (!data && c.length >= 6) ({ data } = await db.from("gift_cards").select(cols).eq("business_id", businessId).eq("code", c).maybeSingle());
  if (!data) return null;
  const g = data as { id: string; code: string; card_number: string | null; balance_cents: number; initial_cents: number; recipient_name: string | null; expires_on: string | null; status: string };
  const why =
    g.status === "inactive" ? "This card hasn't been activated. Sell it first to put money on it."
    : g.status !== "active" ? "This gift card was cancelled."
    : g.expires_on && g.expires_on < today ? "This gift card has expired."
    : g.balance_cents <= 0 ? "This gift card has no balance left."
    : null;
  return { id: g.id, code: g.code, cardNumber: g.card_number, balanceCents: g.balance_cents, initialCents: g.initial_cents, recipientName: g.recipient_name, expiresOn: g.expires_on, usable: !why, why };
}

export interface ClientPackageInfo {
  id: string;
  name: string;
  serviceId: string;
  left: number;
  total: number;
  expiresOn: string | null;
}

/** A client's packages with visits left that haven't expired. */
export async function usablePackages(db: SupabaseClient, businessId: string, clientId: string, today: string): Promise<ClientPackageInfo[]> {
  const { data } = await db.from("client_packages").select("id,name,service_id,visits_total,visits_used,expires_on,status").eq("business_id", businessId).eq("client_id", clientId).eq("status", "active").order("created_at");
  return (data ?? [])
    .filter((p) => p.visits_used < p.visits_total && (!p.expires_on || p.expires_on >= today))
    .map((p) => ({ id: p.id, name: p.name, serviceId: p.service_id, left: p.visits_total - p.visits_used, total: p.visits_total, expiresOn: p.expires_on }));
}
