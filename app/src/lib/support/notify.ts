import "server-only";
import { configuredSender } from "../notify/provider";
import { createAdminClient } from "../supabase/admin";

const HQ = process.env.HQ_URL ?? "https://hq.chairvana.app";
const SITE = process.env.SITE_URL ?? "https://chairvana.app";

async function mail(to: string, subject: string, body: string, fromName: string) {
  const send = configuredSender().email;
  if (!send) return;
  try { await send(to, subject, body, { fromName }); } catch (e) { console.error(`[support] email to ${to} failed: ${(e as Error).message}`); }
}

/** Tells HQ about a ticket: its assignee, or every Support employee when nobody has it yet. */
export async function tellHq(ticket: { id: string; number: number; subject: string; assignee: string | null }, salon: string, what: string) {
  const db = createAdminClient();
  const q = ticket.assignee ? db.from("hq_staff").select("email").eq("id", ticket.assignee).eq("active", true) : db.from("hq_staff").select("email").eq("active", true).overlaps("roles", ["support", "owner"]);
  const { data } = await q;
  for (const s of data ?? []) await mail(s.email as string, `#${ticket.number} ${what}: ${ticket.subject}`, `${salon}: ${what.toLowerCase()} on ticket #${ticket.number}, "${ticket.subject}".\n\nOpen it in HQ: ${HQ}/hq/support/${ticket.id}`, "Chairvana HQ");
}

/** Tells the salon person who opened a ticket that support replied. */
export async function tellSalon(ticket: { id: string; number: number; subject: string; opener_email: string | null }, excerpt: string) {
  if (!ticket.opener_email) return;
  await mail(ticket.opener_email, `Chairvana support replied: ${ticket.subject} (#${ticket.number})`, `${excerpt.slice(0, 1200)}\n\nReply or see the whole conversation: ${SITE}/app/help/tickets/${ticket.id}`, "Chairvana Support");
}
