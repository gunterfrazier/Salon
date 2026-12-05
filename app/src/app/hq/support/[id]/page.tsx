import Link from "next/link";
import { notFound } from "next/navigation";
import HqShell from "@/components/hq/HqShell";
import OpenSalonButton from "@/components/hq/OpenSalonButton";
import { requireHq } from "@/lib/hq/auth";
import { hasRole } from "@/lib/hq/roles";
import { firstReplyDue, PRIORITIES, STATUSES, topicLabel } from "@/lib/support/tickets";
import { createAdminClient } from "@/lib/supabase/admin";
import HqTicketControls from "./HqTicketControls";

export const metadata = { title: "Ticket" };
export const dynamic = "force-dynamic";

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export default async function HqTicket({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireHq(["support"]);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = createAdminClient();
  const { data: t } = await db.from("support_tickets").select("*,businesses(id,name,slug,phone,city,state),staff:opened_by_staff(display_name,role,phone)").eq("id", id).maybeSingle();
  if (!t) notFound();
  const [{ data: msgs }, { data: people }, { data: replies }, { data: others }] = await Promise.all([
    db.from("support_messages").select("id,author_kind,author_name,body,internal,created_at").eq("ticket_id", id).order("created_at"),
    db.from("hq_staff").select("id,name,email").eq("active", true).overlaps("roles", ["support", "owner"]).order("name"),
    db.from("support_saved_replies").select("id,title,body").order("title"),
    db.from("support_tickets").select("id,number,subject,status").eq("business_id", t.business_id).neq("id", id).order("created_at", { ascending: false }).limit(5),
  ]);
  const b = t.businesses as { id: string; name: string; slug: string | null; phone: string | null; city: string | null; state: string | null } | null;
  const who = t.staff as { display_name: string; role: string; phone: string | null } | null;
  const due = firstReplyDue(t);
  const canChange = hasRole(staff.roles, ["support"]);
  return (
    <HqShell staff={staff} current="/hq/support">
      <main className="mx-auto grid max-w-6xl gap-5 px-4 py-6 lg:grid-cols-[1fr_18rem]">
        <div className="min-w-0 space-y-4">
          <nav><Link href="/hq/support" className="text-sm font-semibold underline">Support queue</Link></nav>
          <header>
            <h1 className="text-xl font-semibold">{t.subject}</h1>
            <p className="text-sm text-muted">#{t.number} · {topicLabel(t.topic)} · opened {when(t.created_at)}{!t.first_response_at && ["new", "open"].includes(t.status) ? ` · first reply ${due.late ? "late" : `due ${when(due.due.toISOString())}`}` : ""}</p>
          </header>
          <ol className="space-y-3">
            {(msgs ?? []).map((m) => m.author_kind === "system" ? (
              <li key={m.id} className="text-center text-xs text-muted">{m.body} · {when(m.created_at)}</li>
            ) : (
              <li key={m.id} className={`rounded-2xl border p-3 text-sm ${m.internal ? "border-amber-500/50 bg-amber-500/10" : m.author_kind === "hq" ? "border-foreground/30 bg-surface" : "border-line bg-background"}`}>
                <p className="text-xs text-muted"><strong className="text-foreground">{m.author_name}</strong>{m.author_kind === "hq" ? (m.internal ? " · internal note" : " · Chairvana") : ` · ${b?.name ?? "salon"}`} · {when(m.created_at)}</p>
                <p className="mt-1 whitespace-pre-line">{m.body}</p>
              </li>
            ))}
          </ol>
          {canChange && <HqTicketControls id={t.id} status={t.status} priority={t.priority} assignee={t.assignee} people={(people ?? []).map((p) => ({ id: p.id as string, name: (p.name as string) || (p.email as string) }))} replies={(replies ?? []) as { id: string; title: string; body: string }[]} statuses={STATUSES.map((s) => ({ key: s.key, label: s.label }))} priorities={PRIORITIES.map((p) => ({ key: p.key, label: p.label }))} mode="reply" />}
        </div>
        <aside className="space-y-3 text-sm">
          {canChange && <HqTicketControls id={t.id} status={t.status} priority={t.priority} assignee={t.assignee} people={(people ?? []).map((p) => ({ id: p.id as string, name: (p.name as string) || (p.email as string) }))} replies={[]} statuses={STATUSES.map((s) => ({ key: s.key, label: s.label }))} priorities={PRIORITIES.map((p) => ({ key: p.key, label: p.label }))} mode="fields" />}
          <section className="space-y-1 rounded-2xl border border-line bg-surface p-3">
            <h2 className="font-semibold">{b?.name ?? "Salon"}</h2>
            <p className="text-muted">{[b?.city, b?.state].filter(Boolean).join(", ")}{b?.phone ? ` · ${b.phone}` : ""}</p>
            <p>From {who?.display_name ?? "a team member"}{who?.role ? ` (${who.role.replace("_", " ")})` : ""}{t.opener_email ? <> · <a className="underline" href={`mailto:${t.opener_email}`}>{t.opener_email}</a></> : null}{who?.phone ? <> · <a className="underline" href={`tel:${who.phone}`}>{who.phone}</a></> : null}</p>
            {b && <Link href={`/hq/salons/${b.id}`} className="inline-block font-semibold underline">Salon details</Link>}
            {b && canChange && <div className="pt-2"><OpenSalonButton businessId={b.id} ticketId={t.id} defaultReason={`Ticket #${t.number}: ${t.subject}`.slice(0, 300)} /></div>}
          </section>
          <section className="space-y-1 rounded-2xl border border-line bg-surface p-3 text-xs text-muted">
            <h2 className="text-sm font-semibold text-foreground">Where they were</h2>
            <p>Page: {t.page_url ?? "—"}</p>
            <p className="break-words">Device: {t.user_agent || "—"}</p>
          </section>
          {(others ?? []).length > 0 && (
            <section className="space-y-1 rounded-2xl border border-line bg-surface p-3">
              <h2 className="font-semibold">Other tickets from this salon</h2>
              <ul className="space-y-1">{(others ?? []).map((o) => <li key={o.id}><Link className="underline" href={`/hq/support/${o.id}`}>#{o.number} {o.subject}</Link> <span className="text-xs text-muted">{o.status}</span></li>)}</ul>
            </section>
          )}
        </aside>
      </main>
    </HqShell>
  );
}
