import Link from "next/link";
import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";
import { firstReplyDue, priorityOf, queueOrder, statusOf, topicLabel } from "@/lib/support/tickets";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata = { title: "Support" };
export const dynamic = "force-dynamic";

const VIEWS = [
  { key: "open", label: "Needs us", statuses: ["new", "open"] },
  { key: "mine", label: "Mine", statuses: ["new", "open", "waiting"] },
  { key: "waiting", label: "Waiting on salon", statuses: ["waiting"] },
  { key: "solved", label: "Solved", statuses: ["solved", "closed"] },
] as const;

type Row = { id: string; number: number; subject: string; status: string; priority: string; topic: string; created_at: string; updated_at: string; first_response_at: string | null; assignee: string | null; businesses: { name: string } | null };

const ago = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  return m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`;
};
const left = (min: number) => (min < 0 ? `${Math.abs(min) < 60 ? `${Math.abs(min)} min` : `${Math.round(Math.abs(min) / 60)} h`} late` : min < 60 ? `${min} min left` : `${Math.round(min / 60)} h left`);

/** The support queue: late first reply first, then priority, then oldest. */
export default async function HqSupport({ searchParams }: { searchParams: Promise<{ view?: string; q?: string }> }) {
  const staff = await requireHq(["support"]);
  const sp = await searchParams;
  const view = VIEWS.find((v) => v.key === sp.view) ?? VIEWS[0];
  const db = createAdminClient();
  let q = db.from("support_tickets").select("id,number,subject,status,priority,topic,created_at,updated_at,first_response_at,assignee,businesses(name)").in("status", [...view.statuses]).order("updated_at", { ascending: false }).limit(300);
  if (view.key === "mine") q = q.eq("assignee", staff.id);
  if (sp.q) q = /^\d+$/.test(sp.q) ? q.eq("number", Number(sp.q)) : q.ilike("subject", `%${sp.q.replace(/[%_]/g, "")}%`);
  const [{ data }, { data: people }, counts] = await Promise.all([
    q,
    db.from("hq_staff").select("id,name,email"),
    Promise.all(VIEWS.map((v) => {
      let c = db.from("support_tickets").select("id", { count: "exact", head: true }).in("status", [...v.statuses]);
      if (v.key === "mine") c = c.eq("assignee", staff.id);
      return v.key === "solved" ? Promise.resolve({ count: null }) : c;
    })),
  ]);
  const names = new Map((people ?? []).map((p) => [p.id as string, ((p.name as string) || (p.email as string)).split(" ")[0]]));
  const list = (data ?? []) as unknown as Row[];
  const rows = view.key === "solved" ? list : queueOrder(list);
  return (
    <HqShell staff={staff} current="/hq/support">
      <main className="mx-auto max-w-5xl space-y-4 px-4 py-6">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">Support</h1>
            <p className="text-sm text-muted">First-reply goals: urgent 1 h, high 4 h, normal 24 h, low 72 h.</p>
          </div>
          <span className="flex gap-2">
            <Link href="/hq/support/replies" className="rounded-full border border-line px-4 py-2 text-sm font-semibold">Saved replies</Link>
          </span>
        </header>
        <div className="flex flex-wrap items-center gap-2">
          {VIEWS.map((v, i) => <Link key={v.key} href={`/hq/support?view=${v.key}`} className={`rounded-full px-3 py-1.5 text-sm font-semibold ${v.key === view.key ? "bg-foreground text-background" : "border border-line"}`}>{v.label}{counts[i].count !== null ? ` (${counts[i].count ?? 0})` : ""}</Link>)}
          <form action="/hq/support" className="ml-auto"><input type="hidden" name="view" value={view.key} /><input name="q" defaultValue={sp.q ?? ""} placeholder="Ticket # or subject" aria-label="Search tickets" className="rounded-xl border border-line bg-surface px-3 py-1.5 text-sm" /></form>
        </div>
        {!rows.length ? <p className="rounded-2xl border border-line bg-surface p-4 text-sm text-muted">Nothing here.</p> : (
          <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
            {rows.map((r) => {
              const due = firstReplyDue(r);
              const p = priorityOf(r.priority);
              return (
                <li key={r.id}>
                  <Link href={`/hq/support/${r.id}`} className={`flex flex-wrap items-center justify-between gap-2 p-3 text-sm hover:bg-background ${due.late ? "border-l-4 border-l-red-600" : ""}`}>
                    <span className="min-w-0 flex-1">
                      <span className="font-semibold">{r.subject}</span>
                      <span className="block text-xs text-muted">#{r.number} · {r.businesses?.name ?? "Salon"} · {topicLabel(r.topic)} · {r.assignee ? names.get(r.assignee) ?? "—" : "Unassigned"}</span>
                    </span>
                    <span className="text-right text-xs">
                      <span className={`mr-2 rounded-full px-2 py-0.5 font-semibold ${r.priority === "urgent" ? "bg-red-600/15" : r.priority === "high" ? "bg-amber-500/20" : "bg-background"}`}>{p.label}</span>
                      <span className="text-muted">{statusOf(r.status).label} · {!r.first_response_at && ["new", "open"].includes(r.status) ? <span className={due.late ? "font-semibold text-red-700 dark:text-red-300" : ""}>{left(due.minutesLeft)}</span> : `updated ${ago(r.updated_at)} ago`}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </HqShell>
  );
}
