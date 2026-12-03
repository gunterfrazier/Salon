"use server";

import { loadSalonProfile } from "@/lib/data/salon-profile";
import { placePickupOrder } from "@/lib/store/server";
import { createAdminClient } from "@/lib/supabase/admin";

/** Reserve the bag for pickup at the salon; paid when it's picked up. */
export async function placeOrder(slug: string, input: { items: { productId: string; qty: number }[]; name: string; phone: string; email: string; source: string | null; expectedTotal?: number }) {
  const s = await loadSalonProfile(slug);
  if (!s || !s.shopOpen) return { ok: false as const, priceChanged: false, error: "This shop isn't open right now." };
  return placePickupOrder(createAdminClient(), s.id, input);
}
