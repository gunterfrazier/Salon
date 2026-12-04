import Link from "next/link";
import { StaffShell } from "@/components/StaffShell";
import { getContext } from "@/lib/context";
import { managesTeam } from "@/lib/evaluations/access";
import { DEFAULT_TEMPLATES, kindLabel, overall, scaleLabel } from "@/lib/evaluations/catalog";
import { addDays, todayIn } from "@/lib/time/zone";
import StartEvaluation from "./StartEvaluation";

export const metadata = { title: "Evaluations" };
export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { draft: "Draft", shared: "Waiting for their signature", signed: "Signed" };

/** Owners and managers see and start everyone's; each team member sees their own once it's shared. */
export default async function EvaluationsPage({ searchParams }: { searchParams: Promise<{ staff?: string }> }) {
  const ctx = await getContext();
  const sp = await searchParams;
  const manager = managesTeam(ctx.staff.role);

  if (manager) {
    const { count } = await ctx.supabase.from("eval_templates").select("id", { count: "exact", head: true }).eq("business_id", ctx.business.id);
    if (!count) {
      await ctx.supabase.from("eval_templates").insert(DEFAULT_TEMPLATES.map((t) => ({ business_id: ctx.business.id, name: t.name, kind: t.kind, period_days: t.periodDays, compare: t.compare, metrics: t.metrics, ratings: t.ratings, merit: t.merit })));
    }
  }

  let q = ctx.supabase.from("evaluations").select("id,staff_id,kind,title,period_from,period_to,status,ratings,merit_pct,manager_signed_at,staff_signed_at,updated_at").eq("business_id", ctx.business.id).order("period_to", { ascending: false }).order("updated_at", { ascending: false }).limit(300);
  if (!manager) q = q.eq("staff_id", ctx.staff.id);
  else if (sp.staff) q = q.eq("staff_id", sp.staff);
  const [{ data: evals }, { data: staff }, { data: templates }] = await Promise.all([
    q,
    ctx.supabase.from("staff").select("id,display_name,role,active").eq("business_id", ctx.business.id).order("display_name"),
    manager ? ctx.supabase.from("eval_templates").select("id,name,period_days").eq("business_id", ctx.business.id).eq("archived", false).order("created_at") : Promise.resolve({ data: [] }),
  ]);
  const names = new Map((staff ?? []).map((s) => [s.id as string, s.display_name as string]));
  const today = todayIn(ctx.business.timezone);
  const team = (staff ?? []).filter((s) => s.active && s.id !== ctx.staff.id && s.role !== "renter").map((s) => ({ id: s.id as string, name: s.display_name as string }));

  return (
    <StaffShell current="/app/evaluations">
      <main className="mx-auto max-w-4xl space-y-5 px-4 py-5">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">Evaluations</h1>
            <p className="text-sm text-muted">
              {manager
                ? "New-hire check-ins, annual appraisals and merit reviews: their numbers against the salon average, goals and benchmarks, plus your ratings and notes. Both of you sign."
                : "Your reviews from the salon. Read them, add a comment if you like, and sign."}
            </p>
          </div>
          {manager && <Link href="/app/evaluations/templates" className="rounded-full border border-line px-4 py-2 text-sm font-semibold">Templates</Link>}
        </header>

        {manager && (
          <StartEvaluation team={team} templates={(templates ?? []).map((t) => ({ id: t.id as string, name: t.name as string, from: addDays(today, -(t.period_days as number) + 1), to: today }))} />
        )}

        {manager && team.length > 0 && (
          <form className="flex items-center gap-2 text-sm" action="/app/evaluations">
            <label htmlFor="ev-staff" className="text-muted">Show</label>
            <select id="ev-staff" name="staff" defaultValue={sp.staff ?? ""} className="rounded-xl border border-line bg-surface px-3 py-2">
              <option value="">Everyone</option>
              {(staff ?? []).map((s) => <option key={s.id} value={s.id}>{s.display_name}</option>)}
            </select>
            <button className="rounded-full border border-line px-3 py-2 font-semibold">Go</button>
          </form>
        )}

        {(evals ?? []).length === 0 ? (
          <p className="rounded-2xl border border-line bg-surface p-4 text-sm text-muted">{manager ? "No evaluations yet. Start one above." : "No evaluations have been shared with you yet."}</p>
        ) : (
          <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
            {(evals ?? []).map((e) => {
              const score = overall((e.ratings as { score: number | null }[]) ?? []);
              const waiting = e.status === "shared" && !manager;
              return (
                <li key={e.id}>
                  <Link href={`/app/evaluations/${e.id}`} className="flex flex-wrap items-center justify-between gap-2 p-3 hover:bg-background">
                    <span>
                      <span className="block font-semibold">{e.title}</span>
                      <span className="block text-xs text-muted">
                        {manager ? `${names.get(e.staff_id as string) ?? "Former team member"} · ` : ""}{kindLabel(e.kind as string)} · {fmtDate(e.period_from as string)} – {fmtDate(e.period_to as string)}
                        {e.merit_pct !== null ? ` · ${Number(e.merit_pct)}% increase` : ""}
                      </span>
                    </span>
                    <span className="text-right text-xs">
                      {score !== null && <span className="block font-semibold">{score} · {scaleLabel(Math.round(score))}</span>}
                      <span className={`block ${waiting ? "font-semibold text-amber-700 dark:text-amber-300" : "text-muted"}`}>{waiting ? "Ready for your signature" : STATUS[e.status as string]}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </StaffShell>
  );
}

const fmtDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
