import Link from "next/link";
import { StaffShell } from "@/components/StaffShell";
import { getContext } from "@/lib/context";
import { searchArticles, statusOf } from "@/lib/support/tickets";
import NewTicket from "./NewTicket";

export const metadata = { title: "Help" };
export const dynamic = "force-dynamic";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

/** Help: search how-to articles, see your tickets, or write to Chairvana support. */
export default async function HelpPage({ searchParams }: { searchParams: Promise<{ q?: string; from?: string; new?: string }> }) {
  const ctx = await getContext();
  const sp = await searchParams;
  const [{ data: articles }, { data: tickets }] = await Promise.all([
    ctx.supabase.from("help_articles").select("slug,title,summary,body,topic").eq("published", true).order("views", { ascending: false }).limit(300),
    ctx.supabase.from("support_tickets").select("id,number,subject,status,updated_at,opened_by_user").eq("business_id", ctx.business.id).order("updated_at", { ascending: false }).limit(50),
  ]);
  const found = searchArticles(articles ?? [], sp.q ?? "").slice(0, sp.q ? 20 : 8);
  const open = (tickets ?? []).filter((t) => !["solved", "closed"].includes(t.status as string));
  const done = (tickets ?? []).filter((t) => ["solved", "closed"].includes(t.status as string)).slice(0, 10);
  const row = (t: NonNullable<typeof tickets>[number]) => (
    <li key={t.id}>
      <Link href={`/app/help/tickets/${t.id}`} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm hover:bg-background">
        <span><span className="font-semibold">{t.subject}</span> <span className="text-muted">#{t.number}{t.opened_by_user !== ctx.user.id ? " · from your team" : ""}</span></span>
        <span className={`text-xs ${t.status === "waiting" ? "font-semibold text-amber-700 dark:text-amber-300" : "text-muted"}`}>{statusOf(t.status as string).salon} · {day(t.updated_at as string)}</span>
      </Link>
    </li>
  );
  return (
    <StaffShell current="/app/help">
      <main className="mx-auto max-w-3xl space-y-6 px-4 py-5">
        <header>
          <h1 className="text-2xl font-semibold">Help</h1>
          <p className="text-sm text-muted">Find an answer, or write to Chairvana support. We reply in your Help tickets and by email.</p>
        </header>

        <section className="space-y-2">
          <form action="/app/help" role="search"><input name="q" defaultValue={sp.q ?? ""} placeholder="Search how-to articles, e.g. receipt printer" aria-label="Search help articles" className="w-full rounded-xl border border-line bg-surface px-4 py-3" /></form>
          {found.length > 0 ? (
            <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
              {found.map((a) => <li key={a.slug}><Link href={`/app/help/articles/${a.slug}`} className="block p-3 text-sm hover:bg-background"><span className="font-semibold">{a.title}</span>{a.summary && <span className="block text-muted">{a.summary}</span>}</Link></li>)}
            </ul>
          ) : <p className="text-sm text-muted">{sp.q ? "No articles match. Write to us below." : "How-to articles are on the way."}</p>}
        </section>

        {open.length > 0 && <section className="space-y-2"><h2 className="font-semibold">Open tickets</h2><ul className="divide-y divide-line rounded-2xl border border-line bg-surface">{open.map(row)}</ul></section>}

        <NewTicket startOpen={sp.new === "1" || !!sp.q} from={sp.from} />

        {done.length > 0 && <section className="space-y-2"><h2 className="font-semibold">Solved</h2><ul className="divide-y divide-line rounded-2xl border border-line bg-surface">{done.map(row)}</ul></section>}
      </main>
    </StaffShell>
  );
}
