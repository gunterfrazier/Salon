import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { phoneKey } from "../clients/import";
import { deliverQueued } from "../notify/run";
import { configuredSender, toE164 } from "../notify/provider";
import { cleanBody, contactKey, isUnread, pickCandidate, type Candidate, type InboxChannel, type ThreadFilter } from "./rules";

export interface ThreadSummary {
  id: string;
  channel: InboxChannel;
  contact: string;
  contactName: string | null;
  clientId: string | null;
  status: "open" | "closed";
  assignedTo: string | null;
  lastMessageAt: string;
  unread: boolean;
  preview: string;
}

export interface ThreadMessage {
  id: string;
  direction: "in" | "out";
  body: string;
  authorStaffId: string | null;
  createdAt: string;
  /** For replies: queued, sent, failed or skipped (with the reason). */
  delivery: { status: string; error: string | null } | null;
}

const THREAD_COLS = "id,channel,contact,contact_name,client_id,status,assigned_to,last_message_at,last_inbound_at";

/** Clients with this phone in any salon, with what decides which salon a text belongs to. */
async function candidatesFor(db: SupabaseClient, phone: string): Promise<Candidate[]> {
  const key = phoneKey(phone);
  if (key.length !== 10) return [];
  const { data } = await db.from("clients").select("id,business_id,phone,created_at").ilike("phone", `%${key.slice(-4)}`).limit(200);
  const same = (data ?? []).filter((c) => phoneKey(c.phone as string) === key);
  return Promise.all(same.map(async (c) => {
    const [{ data: out }, { data: visit }] = await Promise.all([
      db.from("messages").select("created_at").eq("client_id", c.id).eq("channel", "sms").order("created_at", { ascending: false }).limit(1).maybeSingle(),
      db.from("appointments").select("start_at").eq("client_id", c.id).order("start_at", { ascending: false }).limit(1).maybeSingle(),
    ]);
    return {
      businessId: c.business_id as string, clientId: c.id as string,
      lastOutboundAt: (out?.created_at as string | undefined) ?? null, lastVisitAt: (visit?.start_at as string | undefined) ?? null,
      clientCreatedAt: c.created_at as string,
    };
  }));
}

/** The thread for this contact at this salon, created when it doesn't exist yet. */
export async function threadFor(db: SupabaseClient, businessId: string, channel: InboxChannel, contact: string, client: { id: string; name: string } | null): Promise<string> {
  const { data: found } = await db.from("inbox_threads").select("id").eq("business_id", businessId).eq("channel", channel).eq("contact", contact).maybeSingle();
  if (found) {
    if (client) await db.from("inbox_threads").update({ client_id: client.id, contact_name: client.name }).eq("id", found.id).is("client_id", null);
    return found.id as string;
  }
  const { data, error } = await db.from("inbox_threads")
    .upsert({ business_id: businessId, channel, contact, client_id: client?.id ?? null, contact_name: client?.name ?? null }, { onConflict: "business_id,channel,contact", ignoreDuplicates: false })
    .select("id").single();
  if (error) throw new Error(error.message);
  return data.id as string;
}

/**
 * A text from a client to the salon number (not STOP/START/HELP). Lands in the
 * thread of the salon they most likely mean; texts from unknown numbers are
 * dropped (there's no salon to show them to). Twilio retries are ignored.
 */
export async function recordInboundText(db: SupabaseClient, msg: { from: string; body: string; providerId: string | null }): Promise<{ threadId: string; businessId: string } | null> {
  const body = cleanBody(msg.body);
  const contact = contactKey("sms", msg.from);
  if (!body || !contact) return null;
  if (msg.providerId) {
    const { data: dup } = await db.from("inbox_messages").select("thread_id,business_id").eq("provider_id", msg.providerId).maybeSingle();
    if (dup) return { threadId: dup.thread_id as string, businessId: dup.business_id as string };
  }
  const pick = pickCandidate(await candidatesFor(db, msg.from));
  if (!pick) return null;
  const { data: c } = await db.from("clients").select("first_name,last_name").eq("id", pick.clientId).single();
  const name = c ? [c.first_name, c.last_name].filter(Boolean).join(" ") : null;
  const threadId = await threadFor(db, pick.businessId, "sms", contact, name ? { id: pick.clientId, name } : null);
  const now = new Date().toISOString();
  const { error } = await db.from("inbox_messages").insert({ thread_id: threadId, business_id: pick.businessId, direction: "in", body, provider_id: msg.providerId });
  if (error && error.code !== "23505") throw new Error(error.message);
  await db.from("inbox_threads").update({ last_message_at: now, last_inbound_at: now, status: "open" }).eq("id", threadId);
  return { threadId, businessId: pick.businessId };
}

/** Threads for the Inbox list, newest first, with this person's unread state. */
export async function listThreads(db: SupabaseClient, businessId: string, staffId: string, filter: ThreadFilter, limit = 100): Promise<ThreadSummary[]> {
  let q = db.from("inbox_threads").select(THREAD_COLS).eq("business_id", businessId);
  if (filter === "closed") q = q.eq("status", "closed");
  else q = q.eq("status", "open");
  if (filter === "mine") q = q.eq("assigned_to", staffId);
  if (filter === "unassigned") q = q.is("assigned_to", null);
  const { data: rows } = await q.order("last_message_at", { ascending: false }).limit(limit);
  const ids = (rows ?? []).map((r) => r.id as string);
  if (!ids.length) return [];
  const [{ data: reads }, { data: msgs }] = await Promise.all([
    db.from("inbox_reads").select("thread_id,read_at").eq("staff_id", staffId).in("thread_id", ids),
    db.from("inbox_messages").select("thread_id,body,created_at").in("thread_id", ids).order("created_at", { ascending: false }).limit(ids.length * 5),
  ]);
  const readAt = new Map((reads ?? []).map((r) => [r.thread_id as string, r.read_at as string]));
  const preview = new Map<string, string>();
  for (const m of msgs ?? []) if (!preview.has(m.thread_id as string)) preview.set(m.thread_id as string, (m.body as string).slice(0, 120));
  return (rows ?? []).map((r) => ({
    id: r.id as string, channel: r.channel as InboxChannel, contact: r.contact as string, contactName: r.contact_name as string | null,
    clientId: r.client_id as string | null, status: r.status as "open" | "closed", assignedTo: r.assigned_to as string | null,
    lastMessageAt: r.last_message_at as string, unread: isUnread(r.last_inbound_at as string | null, readAt.get(r.id as string) ?? null),
    preview: preview.get(r.id as string) ?? "",
  }));
}

/** Open threads with a client message this person hasn't seen, for badges. */
export async function unreadCount(db: SupabaseClient, businessId: string, staffId: string): Promise<number> {
  return (await listThreads(db, businessId, staffId, "open", 200)).filter((t) => t.unread).length;
}

/** One thread with its messages (oldest first); marks it read for this person. */
export async function openThread(db: SupabaseClient, businessId: string, threadId: string, staffId: string): Promise<{ thread: ThreadSummary; messages: ThreadMessage[] } | null> {
  const { data: r } = await db.from("inbox_threads").select(THREAD_COLS).eq("business_id", businessId).eq("id", threadId).maybeSingle();
  if (!r) return null;
  const { data: rows } = await db.from("inbox_messages").select("id,direction,body,author_staff_id,created_at,outbox_id").eq("thread_id", threadId).order("created_at").limit(500);
  const outIds = (rows ?? []).map((m) => m.outbox_id as string | null).filter((x): x is string => !!x);
  const { data: out } = outIds.length ? await db.from("messages").select("id,status,error").in("id", outIds) : { data: [] };
  const delivery = new Map((out ?? []).map((o) => [o.id as string, { status: o.status as string, error: (o.error as string | null) ?? null }]));
  await db.from("inbox_reads").upsert({ thread_id: threadId, staff_id: staffId, read_at: new Date().toISOString() }, { onConflict: "thread_id,staff_id" });
  return {
    thread: {
      id: r.id as string, channel: r.channel as InboxChannel, contact: r.contact as string, contactName: r.contact_name as string | null,
      clientId: r.client_id as string | null, status: r.status as "open" | "closed", assignedTo: r.assigned_to as string | null,
      lastMessageAt: r.last_message_at as string, unread: false, preview: "",
    },
    messages: (rows ?? []).map((m) => ({
      id: m.id as string, direction: m.direction as "in" | "out", body: m.body as string, authorStaffId: m.author_staff_id as string | null,
      createdAt: m.created_at as string, delivery: m.outbox_id ? delivery.get(m.outbox_id as string) ?? null : null,
    })),
  };
}

/**
 * Reply in a thread: queued in the outbox (so delivery and failures are
 * tracked like every other message), then sent right away. Never texts a
 * number that replied STOP.
 */
export async function replyInThread(db: SupabaseClient, salon: { id: string; name: string }, threadId: string, staffId: string, raw: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const body = cleanBody(raw);
  if (!body) return { ok: false, error: "Type a message." };
  const { data: t } = await db.from("inbox_threads").select("id,channel,contact,client_id").eq("business_id", salon.id).eq("id", threadId).maybeSingle();
  if (!t) return { ok: false, error: "Conversation not found." };
  if (t.channel !== "sms") return { ok: false, error: "Email replies aren't connected yet. Reply from the salon's mailbox." };
  if (t.client_id) {
    const { data: c } = await db.from("clients").select("sms_stopped_at").eq("id", t.client_id).single();
    if (c?.sms_stopped_at) return { ok: false, error: "This client replied STOP, so texts to them are off. They can text START to turn them back on." };
  }
  const to = toE164(t.contact as string);
  if (!to) return { ok: false, error: "That phone number can't receive texts." };
  const now = new Date();
  const { data: queued, error } = await db.from("messages").insert({
    business_id: salon.id, client_id: t.client_id, audience: "client", channel: "sms", template: "inbox_reply", body, to_address: to,
    status: "queued", send_after: now.toISOString(),
  }).select("id").single();
  if (error) return { ok: false, error: error.message };
  const { error: mErr } = await db.from("inbox_messages").insert({ thread_id: threadId, business_id: salon.id, direction: "out", body, author_staff_id: staffId, outbox_id: queued.id });
  if (mErr) return { ok: false, error: mErr.message };
  await db.from("inbox_threads").update({ last_message_at: now.toISOString(), status: "open" }).eq("id", threadId);
  await db.from("inbox_reads").upsert({ thread_id: threadId, staff_id: staffId, read_at: now.toISOString() }, { onConflict: "thread_id,staff_id" });
  await deliverQueued(db, configuredSender(), now, new Map([[salon.id, salon.name]]), [queued.id as string]).catch((e) => console.error(`[inbox] send failed: ${e}`));
  return { ok: true };
}
