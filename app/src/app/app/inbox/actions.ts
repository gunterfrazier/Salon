"use server";

import { revalidatePath } from "next/cache";
import { denied, getContext } from "@/lib/context";
import { cleanBody } from "@/lib/inbox/rules";
import { replyInThread } from "@/lib/inbox/server";
import { createAdminClient } from "@/lib/supabase/admin";

type Result = { ok: true } | { ok: false; error: string };

const refresh = () => revalidatePath("/app/inbox");

export async function reply(threadId: string, body: string): Promise<Result> {
  const ctx = await getContext();
  const no = denied(ctx, "inbox.use");
  if (no) return no;
  const r = await replyInThread(createAdminClient(), { id: ctx.business.id, name: ctx.business.name }, threadId, ctx.staff.id, body);
  if (r.ok) refresh();
  return r;
}

/** Give a conversation to someone (or nobody). */
export async function assign(threadId: string, staffId: string | null): Promise<Result> {
  const ctx = await getContext();
  const no = denied(ctx, "inbox.use");
  if (no) return no;
  const db = createAdminClient();
  if (staffId) {
    const { data: s } = await db.from("staff").select("id").eq("business_id", ctx.business.id).eq("id", staffId).eq("active", true).maybeSingle();
    if (!s) return { ok: false, error: "Pick someone on the team." };
  }
  const { data, error } = await db.from("inbox_threads").update({ assigned_to: staffId }).eq("business_id", ctx.business.id).eq("id", threadId).select("id");
  if (error) return { ok: false, error: error.message };
  if (!data?.length) return { ok: false, error: "Conversation not found." };
  refresh();
  return { ok: true };
}

/** Close a finished conversation, or reopen it. A new client message reopens it on its own. */
export async function setOpen(threadId: string, open: boolean): Promise<Result> {
  const ctx = await getContext();
  const no = denied(ctx, "inbox.use");
  if (no) return no;
  const { error } = await createAdminClient().from("inbox_threads").update({ status: open ? "open" : "closed" }).eq("business_id", ctx.business.id).eq("id", threadId);
  if (error) return { ok: false, error: error.message };
  refresh();
  return { ok: true };
}

/** Team chat: visible to everyone on this location's team, never to clients. */
export async function postTeamMessage(body: string): Promise<Result> {
  const ctx = await getContext();
  const no = denied(ctx, "inbox.use");
  if (no) return no;
  const text = cleanBody(body, 2000);
  if (!text) return { ok: false, error: "Type a message." };
  const { error } = await createAdminClient().from("team_messages").insert({ business_id: ctx.business.id, author_staff_id: ctx.staff.id, body: text });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/app/inbox");
  return { ok: true };
}
