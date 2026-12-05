import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { recordAudit } from "../audit/audit";
import { configuredSender } from "../notify/provider";
import type { HqStaff } from "./auth";

export const SESSION_MINUTES = 60;

/**
 * Opens a salon for a Chairvana employee for one hour: a temporary
 * "Chairvana Support" manager on the salon's team, the session recorded, the
 * salon's activity log written, and the owner emailed.
 */
export async function openSupportSession(db: SupabaseClient, me: HqStaff, businessId: string, reason: string, ticketId: string | null): Promise<{ ok: true; until: string } | { ok: false; error: string }> {
  if (!me.authUserId) return { ok: false, error: "Sign in again first." };
  const why = reason.trim().slice(0, 300);
  if (why.length < 3) return { ok: false, error: "Say why you're opening this salon (a ticket number is fine)." };
  const { data: b } = await db.from("businesses").select("id,name").eq("id", businessId).maybeSingle();
  if (!b) return { ok: false, error: "That salon wasn't found." };
  const now = new Date();
  const until = new Date(now.getTime() + SESSION_MINUTES * 60_000).toISOString();
  await closeSessionsFor(db, me.id, now);

  const { data: row } = await db.from("staff").select("id,support_until").eq("business_id", businessId).eq("auth_user_id", me.authUserId).maybeSingle();
  let staffId: string;
  if (row && !row.support_until) {
    // Already on this salon's team for real: nothing to add, the session is still recorded.
    staffId = row.id as string;
  } else if (row) {
    await db.from("staff").update({ active: true, support_until: until, suspended_at: null }).eq("id", row.id);
    staffId = row.id as string;
  } else {
    const { data: made, error } = await db.from("staff").insert({
      business_id: businessId, auth_user_id: me.authUserId, display_name: `Chairvana Support (${me.name.split(" ")[0]})`,
      role: "manager", active: true, bookable: false, support_until: until,
    }).select("id").single();
    if (error || !made) return { ok: false, error: "Couldn't open the salon. Try again." };
    staffId = made.id as string;
  }
  await db.from("support_sessions").insert({ business_id: businessId, hq_staff_id: me.id, staff_id: staffId, ticket_id: ticketId, reason: why, expires_at: until });
  await recordAudit(db, { businessId, actorStaffId: staffId, actorUserId: me.authUserId, action: "support.access_started", subjectType: "staff", subjectId: staffId, after: { employee: me.name, until }, reason: why });
  await tellOwner(db, businessId, b.name as string, `${me.name} from Chairvana support opened ${b.name} in Chairvana to help: "${why}". Their access ends on its own at ${new Date(until).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/Chicago" })} Central. Every change they make is in your Activity log.`);
  return { ok: true, until };
}

/** Ends this employee's open sessions now. */
export async function closeSessionsFor(db: SupabaseClient, hqStaffId: string, now = new Date()) {
  const { data: open } = await db.from("support_sessions").select("id,staff_id,business_id").eq("hq_staff_id", hqStaffId).is("ended_at", null);
  for (const s of open ?? []) await endOne(db, s as { id: string; staff_id: string | null; business_id: string }, now);
}

async function endOne(db: SupabaseClient, s: { id: string; staff_id: string | null; business_id: string }, now: Date) {
  await db.from("support_sessions").update({ ended_at: now.toISOString() }).eq("id", s.id).is("ended_at", null);
  if (s.staff_id) {
    const { data: st } = await db.from("staff").select("support_until").eq("id", s.staff_id).maybeSingle();
    // Only the temporary support record is turned off, never a real team membership.
    if (st?.support_until) {
      await db.from("staff").update({ active: false, support_until: now.toISOString() }).eq("id", s.staff_id);
      await recordAudit(db, { businessId: s.business_id, actorStaffId: s.staff_id, action: "support.access_ended", subjectType: "staff", subjectId: s.staff_id });
    }
  }
}

/** Run by the 5-minute timer: closes sessions past their hour (access already stopped at the hour). */
export async function closeExpiredSessions(db: SupabaseClient, now = new Date()): Promise<number> {
  const { data } = await db.from("support_sessions").select("id,staff_id,business_id").is("ended_at", null).lt("expires_at", now.toISOString());
  for (const s of data ?? []) await endOne(db, s as { id: string; staff_id: string | null; business_id: string }, now);
  return (data ?? []).length;
}

async function tellOwner(db: SupabaseClient, businessId: string, salon: string, body: string) {
  const send = configuredSender().email;
  if (!send) return;
  const { data } = await db.from("staff").select("email").eq("business_id", businessId).eq("role", "owner").eq("active", true).is("support_until", null).not("email", "is", null);
  for (const o of data ?? []) {
    try { await send(o.email as string, `Chairvana support opened ${salon}`, body, { fromName: "Chairvana Support" }); } catch { /* the session still counts */ }
  }
}
