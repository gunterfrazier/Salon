import "server-only";
import type { Ctx } from "../context";
import { visibleClientIds } from "../data/client-scope";
import { createAdminClient } from "../supabase/admin";

export const bookingId = (value: unknown): value is string =>
  typeof value === "string" && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value);

export function canBookFromInbox(ctx: Ctx) {
  return ctx.has("inbox") && ctx.can("inbox.use") && ctx.can("booking.manage");
}

export async function inboxBookingClient(ctx: Ctx, threadId: string): Promise<string | null> {
  if (!canBookFromInbox(ctx) || !bookingId(threadId)) return null;
  const { data, error } = await createAdminClient().from("inbox_threads").select("client_id")
    .eq("business_id", ctx.business.id).eq("id", threadId).eq("status", "open").maybeSingle();
  if (error) throw new Error("Could not read the Inbox conversation.");
  if (!data?.client_id) return null;
  const allowed = await visibleClientIds(ctx);
  return allowed && !allowed.has(data.client_id) ? null : data.client_id as string;
}

export async function savedInboxBooking(ctx: Ctx, threadId: string, requestId: string) {
  const { data, error } = await createAdminClient().from("inbox_booking_requests").select("appointment_id")
    .eq("business_id", ctx.business.id).eq("thread_id", threadId).eq("request_id", requestId)
    .eq("staff_id", ctx.staff.id).maybeSingle();
  if (error) throw new Error("Could not check the previous booking.");
  return data;
}
