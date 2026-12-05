"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { audit, hqActor } from "@/lib/hq/auth";
import { closeSessionsFor, openSupportSession } from "@/lib/hq/support-access";
import { BUSINESS_COOKIE } from "@/lib/setup/bootstrap";
import { createAdminClient } from "@/lib/supabase/admin";

/** Opens the salon's app for one hour, then goes there (on the HQ address, with two-step sign-in). */
export async function startSupport(businessId: string, reason: string, ticketId: string | null): Promise<{ ok: false; error: string }> {
  const me = await hqActor(["support"]);
  if (!me) return { ok: false, error: "Your role doesn't include support access." };
  const db = createAdminClient();
  const r = await openSupportSession(db, me, businessId, reason, ticketId && /^[0-9a-f-]{36}$/i.test(ticketId) ? ticketId : null);
  if (!r.ok) return r;
  await audit(me, "support.access_started", { type: "business", id: businessId }, { reason: reason.trim().slice(0, 300), until: r.until });
  (await cookies()).set(BUSINESS_COOKIE, businessId, { path: "/", httpOnly: true, sameSite: "lax", secure: true, maxAge: 3600 });
  redirect("/app/today");
}

/** Ends support access now and goes back to HQ. */
export async function endSupport(): Promise<void> {
  const me = await hqActor(["support"]);
  if (me) {
    await closeSessionsFor(createAdminClient(), me.id);
    await audit(me, "support.access_ended");
  }
  (await cookies()).delete(BUSINESS_COOKIE);
  redirect("/hq/salons");
}
