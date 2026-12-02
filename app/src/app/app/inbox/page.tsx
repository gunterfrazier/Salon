import Link from "next/link";
import { StaffShell } from "@/components/StaffShell";
import { openAIConfig } from "@/lib/ai/openai";
import { pilotEnabled } from "@/lib/ai/pilot";
import { canUseTask, type AiTask } from "@/lib/ai/tasks";
import { loadPublicServices } from "@/lib/data/public-booking";
import { DraftForm } from "../ai/AiTools";
import { requirePermission } from "@/lib/context";
import { canBookFromInbox, inboxBookingClient } from "@/lib/inbox/booking";
import { listThreads, openThread } from "@/lib/inbox/server";
import { isThreadFilter, showContact, type ThreadFilter } from "@/lib/inbox/rules";
import { createAdminClient } from "@/lib/supabase/admin";
import { TeamChat, ThreadPane } from "./InboxView";

export const metadata = { title: "Inbox" };
export const dynamic = "force-dynamic";

const FILTERS: { key: ThreadFilter; label: string }[] = [
  { key: "open", label: "All open" },
  { key: "unassigned", label: "Unassigned" },
  { key: "mine", label: "Assigned to me" },
  { key: "closed", label: "Closed" },
];

/**
 * One queue for client conversations at this location, plus team chat kept
 * apart from client threads. Client texts to the salon number land here.
 */
export default async function InboxPage({ searchParams }: { searchParams: Promise<{ f?: string; t?: string; tab?: string }> }) {
  const ctx = await requirePermission("inbox.use");
  const sp = await searchParams;
  const tab = sp.tab === "team" ? "team" : "clients";
  const filter: ThreadFilter = sp.f && isThreadFilter(sp.f) ? sp.f : "open";
  const db = createAdminClient();
  const [threads, { data: team }] = await Promise.all([
    tab === "clients" ? listThreads(db, ctx.business.id, ctx.staff.id, filter) : Promise.resolve([]),
    db.from("staff").select("id,display_name").eq("business_id", ctx.business.id).eq("active", true).is("suspended_at", null).order("display_name"),
  ]);
  const people = (team ?? []).map((t) => ({ id: t.id as string, name: t.display_name as string }));
  const selected = tab === "clients" && sp.t ? await openThread(db, ctx.business.id, sp.t, ctx.staff.id) : null;
  const canReviewBooking = selected && selected.thread.status === "open" && canBookFromInbox(ctx);
  const bookingClient = canReviewBooking && selected.thread.clientId
    ? await inboxBookingClient(ctx, selected.thread.id).catch(() => null) : null;
  const draftTasks = (["hours", "service", "policy"] as AiTask[]).filter((task) => canUseTask(ctx.can, ctx.has, task));
  const canDraft = selected && ctx.has("inbox") && draftTasks.length > 0 && openAIConfig() &&
    await pilotEnabled(ctx.business.id).catch(() => false);
  const menu = canDraft ? await loadPublicServices(ctx.business.id).catch(() => []) : [];
  const draftServices = menu.filter((service) => !service.is_add_on).map(({ id, name }) => ({ id, name }));
  const { data: chat } = tab === "team"
    ? await db.from("team_messages").select("id,author_staff_id,body,created_at").eq("business_id", ctx.business.id).eq("channel", "general").order("created_at", { ascending: false }).limit(100)
    : { data: null };
  const when = (iso: string) => new Intl.DateTimeFormat("en-US", { timeZone: ctx.business.timezone, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
  const tabLink = (active: boolean) => `rounded-full px-4 py-2 text-sm font-semibold ${active ? "bg-foreground text-background" : "border border-line"}`;

  return (
    <StaffShell current="/app/inbox">
      <main className="mx-auto max-w-5xl space-y-4 px-4 py-4">
        <header className="space-y-2">
          <h1 className="font-display text-3xl">Inbox</h1>
          <nav aria-label="Inbox sections" className="flex gap-2">
            <Link href="/app/inbox" aria-current={tab === "clients" ? "page" : undefined} className={tabLink(tab === "clients")}>Clients</Link>
            <Link href="/app/inbox?tab=team" aria-current={tab === "team" ? "page" : undefined} className={tabLink(tab === "team")}>Team chat</Link>
          </nav>
        </header>

        {tab === "team" ? (
          <TeamChat me={ctx.staff.id} names={Object.fromEntries(people.map((p) => [p.id, p.name]))}
            messages={(chat ?? []).reverse().map((m) => ({ id: m.id as string, author: m.author_staff_id as string | null, body: m.body as string, when: when(m.created_at as string) }))} />
        ) : (
          <div className="grid gap-4 lg:grid-cols-[22rem_1fr]">
            <section aria-label="Conversations" className="space-y-2">
              <nav aria-label="Filter conversations" className="flex flex-wrap gap-2">
                {FILTERS.map((f) => (
                  <Link key={f.key} href={`/app/inbox?f=${f.key}`} aria-current={filter === f.key ? "page" : undefined}
                    className={`rounded-lg px-3 py-1.5 text-sm ${filter === f.key ? "bg-surface font-semibold ring-1 ring-foreground" : "border border-line"}`}>{f.label}</Link>
                ))}
              </nav>
              {threads.length === 0 ? (
                <p className="rounded-xl border border-line bg-surface p-4 text-sm text-muted">
                  {filter === "open" ? "No conversations yet. When a client texts the salon number, it shows up here." : "Nothing here."}
                </p>
              ) : (
                <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
                  {threads.map((t) => (
                    <li key={t.id}>
                      <Link href={`/app/inbox?f=${filter}&t=${t.id}`} aria-current={selected?.thread.id === t.id ? "true" : undefined}
                        className={`block space-y-0.5 px-4 py-3 ${selected?.thread.id === t.id ? "bg-background" : ""}`}>
                        <span className="flex items-baseline justify-between gap-2">
                          <span className={t.unread ? "font-bold" : "font-semibold"}>{t.contactName ?? showContact(t.channel, t.contact)}{t.unread && <span className="ml-2 rounded-full bg-accent px-2 text-xs text-on-accent">New</span>}</span>
                          <span className="shrink-0 text-xs text-muted">{when(t.lastMessageAt)}</span>
                        </span>
                        <span className="block truncate text-sm text-muted">{t.preview || "No messages yet"}</span>
                        <span className="block text-xs text-muted">{t.assignedTo ? `Assigned to ${people.find((p) => p.id === t.assignedTo)?.name ?? "former team member"}` : "Unassigned"}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section aria-label="Conversation">
              {selected ? (
                <div className="space-y-3">
                  {canReviewBooking && (bookingClient
                    ? <Link className="staff-control" href={`/app/calendar?inbox=${selected.thread.id}`}>Review booking</Link>
                    : <p className="rounded-xl border border-line bg-surface p-3 text-sm text-muted">This conversation needs a verified client record before you can book from Inbox.</p>)}
                  {canDraft && <details className="staff-filter">
                    <summary className="cursor-pointer py-2 font-semibold focus-visible:outline-2">Draft with AI</summary>
                    <DraftForm key={selected.thread.id} businessId={ctx.business.id} tasks={draftTasks} services={draftServices} handoffHref="#conversation-controls" />
                  </details>}
                  <div id="conversation-controls" className="scroll-mt-4">
                    <ThreadPane
                      thread={{ ...selected.thread, title: selected.thread.contactName ?? showContact(selected.thread.channel, selected.thread.contact), contactShown: showContact(selected.thread.channel, selected.thread.contact) }}
                      messages={selected.messages.map((m) => ({ ...m, when: when(m.createdAt), author: m.authorStaffId ? people.find((p) => p.id === m.authorStaffId)?.name ?? "Team" : null }))}
                      people={people}
                      me={ctx.staff.id}
                    />
                  </div>
                </div>
              ) : (
                <p className="rounded-xl border border-dashed border-line p-6 text-sm text-muted">Pick a conversation to read and reply.</p>
              )}
            </section>
          </div>
        )}
      </main>
    </StaffShell>
  );
}
