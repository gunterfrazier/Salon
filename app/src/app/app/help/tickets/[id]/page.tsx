import Link from "next/link";
import { notFound } from "next/navigation";
import { StaffShell } from "@/components/StaffShell";
import { getContext } from "@/lib/context";
import { statusOf, topicLabel } from "@/lib/support/tickets";
import TicketReply from "./TicketReply";

export const metadata = { title: "Support ticket" };
export const dynamic = "force-dynamic";

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export default async function SalonTicket({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await getContext();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { data: t } = await ctx.supabase.from("support_tickets").select("id,number,subject,status,topic,created_at").eq("id", id).maybeSingle();
  if (!t) notFound();
  const { data: msgs } = await ctx.supabase.from("support_messages").select("id,author_kind,author_name,body,created_at").eq("ticket_id", id).order("created_at");
  return (
    <StaffShell current="/app/help">
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-5">
        <nav><Link href="/app/help" className="text-sm font-semibold underline">Help</Link></nav>
        <header>
          <h1 className="text-xl font-semibold">{t.subject}</h1>
          <p className="text-sm text-muted">#{t.number} · {topicLabel(t.topic)} · {statusOf(t.status).salon}</p>
        </header>
        <ol className="space-y-3">
          {(msgs ?? []).map((m) => m.author_kind === "system" ? (
            <li key={m.id} className="text-center text-xs text-muted">{m.body} · {when(m.created_at)}</li>
          ) : (
            <li key={m.id} className={`rounded-2xl border p-3 text-sm ${m.author_kind === "hq" ? "border-foreground/30 bg-surface" : "border-line bg-background"}`}>
              <p className="text-xs text-muted"><strong className="text-foreground">{m.author_kind === "hq" ? `${m.author_name} · Chairvana support` : m.author_name}</strong> · {when(m.created_at)}</p>
              <p className="mt-1 whitespace-pre-line">{m.body}</p>
            </li>
          ))}
        </ol>
        <TicketReply id={t.id} closed={t.status === "closed"} solved={t.status === "solved"} />
      </main>
    </StaffShell>
  );
}
