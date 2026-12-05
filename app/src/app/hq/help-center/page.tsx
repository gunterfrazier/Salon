import HqShell from "@/components/hq/HqShell";
import { requireHq } from "@/lib/hq/auth";
import { TOPICS } from "@/lib/support/tickets";
import { createAdminClient } from "@/lib/supabase/admin";
import ArticlesEditor from "./ArticlesEditor";

export const metadata = { title: "Help center" };
export const dynamic = "force-dynamic";

/** How-to articles salons search from Help. Most-read first. */
export default async function HqHelpCenter() {
  const staff = await requireHq(["support"]);
  const { data } = await createAdminClient().from("help_articles").select("id,slug,title,summary,body,topic,published,views,updated_at").order("published", { ascending: false }).order("views", { ascending: false });
  return (
    <HqShell staff={staff} current="/hq/help-center">
      <main className="mx-auto max-w-4xl space-y-4 px-4 py-6">
        <h1 className="text-2xl font-semibold">Help center</h1>
        <p className="text-sm text-muted">How-to articles salons find from the Help button in the app. Published articles show right away; drafts don&rsquo;t.</p>
        <ArticlesEditor articles={(data ?? []) as { id: string; slug: string; title: string; summary: string; body: string; topic: string; published: boolean; views: number; updated_at: string }[]} topics={TOPICS.map((t) => ({ key: t.key, label: t.label }))} />
      </main>
    </HqShell>
  );
}
