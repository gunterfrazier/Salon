import Link from "next/link";
import { notFound } from "next/navigation";
import { StaffShell } from "@/components/StaffShell";
import { getContext } from "@/lib/context";
import { managesTeam } from "@/lib/evaluations/access";
import { cleanCompare, cleanMetrics, kindLabel, overall, scaleLabel, type RatingEntry } from "@/lib/evaluations/catalog";
import { evaluationResults } from "@/lib/evaluations/load";
import type { Results } from "@/lib/evaluations/values";
import EvalEditor from "./EvalEditor";
import { ManagerActions, PrintButton, StylistSign } from "./EvalActions";
import ClientFeedback from "./ClientFeedback";
import Numbers from "./Numbers";

export const metadata = { title: "Evaluation" };
export const dynamic = "force-dynamic";

const fmtDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const fmtWhen = (iso: string, tz: string) => new Date(iso).toLocaleString("en-US", { timeZone: tz, month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

export default async function EvaluationPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await getContext();
  const { id } = await params;
  const { data: e } = await ctx.supabase.from("evaluations").select("*").eq("id", id).eq("business_id", ctx.business.id).maybeSingle();
  if (!e) notFound();
  const manager = managesTeam(ctx.staff.role);
  const ids = [e.staff_id, e.manager_signed_by].filter(Boolean) as string[];
  const { data: people } = await ctx.supabase.from("staff").select("id,display_name").in("id", ids);
  const name = (sid: string | null) => people?.find((p) => p.id === sid)?.display_name ?? "Former team member";
  const draft = e.status === "draft";
  const results: Results = (e.results as Results | null) ?? (await evaluationResults(ctx, e.staff_id, e.period_from, e.period_to));
  const metrics = cleanMetrics(e.metrics);
  const compare = cleanCompare(e.compare);
  const ratings = (e.ratings as RatingEntry[]) ?? [];
  const score = overall(ratings);
  const tz = ctx.business.timezone;

  return (
    <StaffShell current="/app/evaluations">
      <main className="mx-auto max-w-4xl space-y-5 px-4 py-5 print:max-w-none print:p-0">
        <nav className="print:hidden"><Link href="/app/evaluations" className="text-sm font-semibold underline">All evaluations</Link></nav>
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm text-muted">{ctx.business.name} · {kindLabel(e.kind)}</p>
            <h1 className="text-2xl font-semibold">{e.title}</h1>
            <p className="text-sm text-muted">{name(e.staff_id)} · {fmtDate(e.period_from)} – {fmtDate(e.period_to)}</p>
          </div>
          {!draft && <PrintButton />}
        </header>

        {draft && manager ? (
          <EvalEditor
            id={e.id}
            merit={e.merit}
            initial={{ title: e.title, periodFrom: e.period_from, periodTo: e.period_to, compare, metrics, ratings, strengths: e.strengths, improvements: e.improvements, nextGoals: e.next_goals, meritPct: e.merit_pct === null ? "" : String(Number(e.merit_pct)) }}
            mine={results.mine}
            salon={results.salon}
          >
            <ClientFeedback feedback={results.feedback} />
          </EvalEditor>
        ) : (
          <>
            <Numbers metrics={metrics} compare={compare} mine={results.mine} salon={results.salon} />
            <ClientFeedback feedback={results.feedback} />
            {e.results && <p className="text-xs text-muted">Numbers as of {fmtWhen((e.results as Results).at, tz)}, when the evaluation was signed.</p>}

            {ratings.length > 0 && (
              <section className="space-y-2">
                <div className="flex items-baseline justify-between">
                  <h2 className="font-semibold">Ratings</h2>
                  {score !== null && <p className="text-sm"><strong>{score}</strong> of 5 overall · {scaleLabel(Math.round(score))}</p>}
                </div>
                <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
                  {ratings.map((r) => (
                    <li key={r.label} className="p-3">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="font-semibold">{r.label}</span>
                        <span className="text-sm"><Dots n={r.score} /> {r.score ?? "—"} · {scaleLabel(r.score)}</span>
                      </div>
                      {r.help && <p className="text-xs text-muted">{r.help}</p>}
                      {r.note && <p className="mt-1 whitespace-pre-line text-sm">{r.note}</p>}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {[["Strengths", e.strengths], ["To work on", e.improvements], ["Goals for next period", e.next_goals]].filter(([, v]) => v).map(([h, v]) => (
              <section key={h} className="space-y-1">
                <h2 className="font-semibold">{h}</h2>
                <p className="whitespace-pre-line rounded-2xl border border-line bg-surface p-3 text-sm">{v}</p>
              </section>
            ))}

            {e.merit && (
              <section className="rounded-2xl border border-line bg-surface p-3">
                <h2 className="font-semibold">Merit increase</h2>
                <p className="text-sm">{e.merit_pct === null ? "None recommended." : `${Number(e.merit_pct)}% recommended.`}</p>
              </section>
            )}

            <section className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-line bg-surface p-3 text-sm">
                <p className="text-xs text-muted">Manager</p>
                <p className="font-semibold">{e.manager_signed_at ? name(e.manager_signed_by) : "Not signed"}</p>
                {e.manager_signed_at && <p className="text-xs text-muted">Signed {fmtWhen(e.manager_signed_at, tz)}</p>}
              </div>
              <div className="rounded-2xl border border-line bg-surface p-3 text-sm">
                <p className="text-xs text-muted">Team member</p>
                <p className="font-semibold">{e.staff_signed_at ? name(e.staff_id) : "Not signed yet"}</p>
                {e.staff_signed_at && <p className="text-xs text-muted">Signed {fmtWhen(e.staff_signed_at, tz)}. Signing means they&rsquo;ve read it, not that they agree.</p>}
                {e.staff_comment && <p className="mt-2 whitespace-pre-line">&ldquo;{e.staff_comment}&rdquo;</p>}
              </div>
            </section>

            {e.status === "shared" && e.staff_id === ctx.staff.id && <StylistSign id={e.id} />}
            {manager && e.status === "shared" && <ManagerActions id={e.id} />}
          </>
        )}
      </main>
    </StaffShell>
  );
}

function Dots({ n }: { n: number | null }) {
  return (
    <span aria-hidden className="tracking-tight">
      {[1, 2, 3, 4, 5].map((i) => <span key={i} className={n !== null && i <= n ? "text-foreground" : "text-line"}>●</span>)}
    </span>
  );
}
