"use server";

import { revalidatePath } from "next/cache";
import { audit, hqActor } from "@/lib/hq/auth";
import { tellSalon } from "@/lib/support/notify";
import { cleanReply, PRIORITIES, STATUSES } from "@/lib/support/tickets";
import { createAdminClient } from "@/lib/supabase/admin";

type Result = { ok: true } | { ok: false; error: string };
const NOPE = { ok: false as const, error: "Your role doesn't include support." };

/** A reply the salon sees (and gets by email), or an internal note only HQ sees. */
export async function hqReply(id: string, body: string, opts: { internal: boolean; status?: string }): Promise<Result> {
  const me = await hqActor(["support"]);
  if (!me) return NOPE;
  const c = cleanReply(body);
  if (!c.ok) return c;
  const db = createAdminClient();
  const { data: t } = await db.from("support_tickets").select("id,number,subject,opener_email,first_response_at,assignee,status").eq("id", id).maybeSingle();
  if (!t) return { ok: false, error: "That ticket wasn't found." };
  const now = new Date().toISOString();
  await db.from("support_messages").insert({ ticket_id: id, author_kind: "hq", author_hq: me.id, author_name: me.name.split(" ")[0], body: c.body, internal: opts.internal });
  const status = STATUSES.some((s) => s.key === opts.status) ? opts.status! : opts.internal ? (t.status === "new" ? "open" : t.status) : "waiting";
  await db.from("support_tickets").update({
    status,
    updated_at: now,
    assignee: t.assignee ?? me.id,
    ...(opts.internal ? {} : { last_hq_at: now, first_response_at: t.first_response_at ?? now }),
    ...(status === "solved" ? { solved_at: now } : {}),
  }).eq("id", id);
  if (!opts.internal) await tellSalon(t, c.body);
  await audit(me, opts.internal ? "ticket.note" : "ticket.reply", { type: "ticket", id }, { status });
  revalidatePath(`/hq/support/${id}`);
  revalidatePath("/hq/support");
  return { ok: true };
}

export async function updateTicket(id: string, patch: { status?: string; priority?: string; assignee?: string | null }): Promise<Result> {
  const me = await hqActor(["support"]);
  if (!me) return NOPE;
  const db = createAdminClient();
  const up: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.status && STATUSES.some((s) => s.key === patch.status)) { up.status = patch.status; if (patch.status === "solved") up.solved_at = up.updated_at; }
  if (patch.priority && PRIORITIES.some((p) => p.key === patch.priority)) up.priority = patch.priority;
  if (patch.assignee !== undefined) {
    if (patch.assignee) {
      const { data: s } = await db.from("hq_staff").select("id").eq("id", patch.assignee).eq("active", true).maybeSingle();
      if (!s) return { ok: false, error: "Pick an active employee." };
    }
    up.assignee = patch.assignee;
  }
  const { error } = await db.from("support_tickets").update(up).eq("id", id);
  if (error) return { ok: false, error: "Couldn't save. Try again." };
  if (patch.status) await db.from("support_messages").insert({ ticket_id: id, author_kind: "system", author_name: me.name, body: `${me.name.split(" ")[0]} set this to ${STATUSES.find((s) => s.key === patch.status)!.label.toLowerCase()}.` });
  await audit(me, "ticket.update", { type: "ticket", id }, patch);
  revalidatePath(`/hq/support/${id}`);
  revalidatePath("/hq/support");
  return { ok: true };
}

export async function saveReply(id: string | null, title: string, body: string): Promise<Result> {
  const me = await hqActor(["support"]);
  if (!me) return NOPE;
  const t = title.trim().slice(0, 80), b = body.trim().slice(0, 5000);
  if (!t || !b) return { ok: false, error: "Give it a title and the reply text." };
  const db = createAdminClient();
  const { error } = id
    ? await db.from("support_saved_replies").update({ title: t, body: b, updated_at: new Date().toISOString() }).eq("id", id)
    : await db.from("support_saved_replies").insert({ title: t, body: b, created_by: me.id });
  if (error) return { ok: false, error: "Couldn't save. Try again." };
  revalidatePath("/hq/support/replies");
  return { ok: true };
}

export async function deleteReply(id: string): Promise<Result> {
  const me = await hqActor(["support"]);
  if (!me) return NOPE;
  await createAdminClient().from("support_saved_replies").delete().eq("id", id);
  revalidatePath("/hq/support/replies");
  return { ok: true };
}
