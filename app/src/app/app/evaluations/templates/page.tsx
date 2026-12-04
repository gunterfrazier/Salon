import Link from "next/link";
import { redirect } from "next/navigation";
import { StaffShell } from "@/components/StaffShell";
import { getContext } from "@/lib/context";
import { managesTeam } from "@/lib/evaluations/access";
import { cleanCompare, cleanMetrics, cleanRatings, type Kind } from "@/lib/evaluations/catalog";
import TemplatesEditor from "./TemplatesEditor";

export const metadata = { title: "Evaluation templates" };
export const dynamic = "force-dynamic";

export default async function TemplatesPage() {
  const ctx = await getContext();
  if (!managesTeam(ctx.staff.role)) redirect("/app/evaluations");
  const { data } = await ctx.supabase.from("eval_templates").select("*").eq("business_id", ctx.business.id).eq("archived", false).order("created_at");
  return (
    <StaffShell current="/app/evaluations">
      <main className="mx-auto max-w-4xl space-y-5 px-4 py-5">
        <nav><Link href="/app/evaluations" className="text-sm font-semibold underline">All evaluations</Link></nav>
        <header>
          <h1 className="text-2xl font-semibold">Evaluation templates</h1>
          <p className="text-sm text-muted">Choose the numbers, what they&rsquo;re compared with, salon goals and benchmarks, and the items you rate. Changes apply to new evaluations; ones already started keep theirs.</p>
        </header>
        <TemplatesEditor templates={(data ?? []).map((t) => ({
          id: t.id as string, name: t.name as string, kind: t.kind as Kind, periodDays: t.period_days as number,
          compare: cleanCompare(t.compare), metrics: cleanMetrics(t.metrics), ratings: cleanRatings(t.ratings), merit: t.merit as boolean,
        }))} />
      </main>
    </StaffShell>
  );
}
