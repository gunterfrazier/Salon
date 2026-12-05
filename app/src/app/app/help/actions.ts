"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { getContext } from "@/lib/context";
import { tellHq } from "@/lib/support/notify";
import { cleanNewTicket, cleanReply } from "@/lib/support/tickets";
import { createAdminClient } from "@/lib/supabase/admin";

type Result = { ok: true; id?: string } | { ok: false; error: string };

export async function openTicket(input: { topic: string; subject: string; body: string; urgent: boolean; pageUrl?: string }): Promise<Result> {
  const ctx = await getContext();
  const c = cleanNewTicket(input);
  if (!c.ok) return c;
  const db = createAdminClient();
  const { count } = await db.from("support_tickets").select("id", { count: "exact", head: true }).eq("opened_by_user", ctx.user.id).gte("created_at", new Date(Date.now() - 86_400_000).toISOString());
  if ((count ?? 0) >= 10) return { ok: false, error: "That's a lot of tickets today. Reply on an open one, or call us if it's urgent." };
  const h = await headers();
  const { data: t, error } = await db.from("support_tickets").insert({
    business_id: ctx.business.id, opened_by_staff: ctx.staff.id, opened_by_user: ctx.user.id, opener_email: ctx.user.email ?? null,
    topic: c.value.topic, subject: c.value.subject, priority: c.value.priority, page_url: c.value.pageUrl, user_agent: (h.get("user-agent") ?? "").slice(0, 300),
  }).select("id,number,subject,assignee").single();
  if (error || !t) return { ok: false, error: "Couldn't send it. Try again." };
  await db.from("support_messages").insert({ ticket_id: t.id, author_kind: "salon", author_staff: ctx.staff.id, author_name: ctx.staff.display_name, body: c.value.body });
  await tellHq(t, ctx.business.name, c.value.priority === "urgent" ? "Urgent new ticket" : "New ticket");
  revalidatePath("/app/help");
  return { ok: true, id: t.id };
}

/** The salon adds to its ticket (reopening it if it was solved or waiting). */
export async function replyTicket(id: string, body: string, solved = false): Promise<Result> {
  const ctx = await getContext();
  // Row-level security decides whether this person can see the ticket.
  const { data: mine } = await ctx.supabase.from("support_tickets").select("id,number,subject,assignee,status").eq("id", id).maybeSingle();
  if (!mine) return { ok: false, error: "That ticket wasn't found." };
  const db = createAdminClient();
  const now = new Date().toISOString();
  if (solved && !body.trim()) {
    await db.from("support_tickets").update({ status: "solved", solved_at: now, updated_at: now }).eq("id", id);
    await db.from("support_messages").insert({ ticket_id: id, author_kind: "system", author_name: ctx.staff.display_name, body: `${ctx.staff.display_name} marked this solved.` });
    revalidatePath(`/app/help/tickets/${id}`);
    return { ok: true };
  }
  const c = cleanReply(body);
  if (!c.ok) return c;
  await db.from("support_messages").insert({ ticket_id: id, author_kind: "salon", author_staff: ctx.staff.id, author_name: ctx.staff.display_name, body: c.body });
  await db.from("support_tickets").update({ status: solved ? "solved" : "open", solved_at: solved ? now : null, last_salon_at: now, updated_at: now }).eq("id", id);
  if (!solved) await tellHq(mine as { id: string; number: number; subject: string; assignee: string | null }, ctx.business.name, "Salon replied");
  revalidatePath(`/app/help/tickets/${id}`);
  return { ok: true };
}
