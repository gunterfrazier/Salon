import Link from "next/link";
import { notFound } from "next/navigation";
import { StaffShell } from "@/components/StaffShell";
import { getContext } from "@/lib/context";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function HelpArticle({ params }: { params: Promise<{ slug: string }> }) {
  const ctx = await getContext();
  const { slug } = await params;
  const { data: a } = await ctx.supabase.from("help_articles").select("id,title,summary,body,updated_at,views").eq("slug", slug).eq("published", true).maybeSingle();
  if (!a) notFound();
  await createAdminClient().from("help_articles").update({ views: (a.views as number) + 1 }).eq("id", a.id);
  return (
    <StaffShell current="/app/help">
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-5">
        <nav><Link href="/app/help" className="text-sm font-semibold underline">Help</Link></nav>
        <article className="space-y-3">
          <h1 className="text-2xl font-semibold">{a.title}</h1>
          {a.summary && <p className="text-muted">{a.summary}</p>}
          <div className="whitespace-pre-line leading-relaxed">{a.body}</div>
          <p className="text-xs text-muted">Updated {new Date(a.updated_at).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}</p>
        </article>
        <p className="rounded-2xl border border-line bg-surface p-3 text-sm">Didn&rsquo;t answer it? <Link href="/app/help?new=1" className="font-semibold underline">Contact support</Link></p>
      </main>
    </StaffShell>
  );
}
