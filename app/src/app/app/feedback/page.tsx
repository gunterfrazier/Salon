import Link from "next/link";
import { StaffShell } from "@/components/StaffShell";
import { getContext } from "@/lib/context";
import { managesTeam } from "@/lib/evaluations/access";
import type { Answers, Question } from "@/lib/surveys/questions";
import { surveySettings } from "@/lib/surveys/settings";
import { headline, questionStats, type Headline, type QuestionStat, type Resp } from "@/lib/surveys/summary";

export const metadata = { title: "Client feedback" };
export const dynamic = "force-dynamic";

const RANGES = [30, 90, 365] as const;
function rangeFor(days: number) {
  const now = Date.now();
  return { from: new Date(now - days * 86_400_000).toISOString(), to: new Date(now + 86_400_000).toISOString() };
}
const fmtDay = (iso: string, tz: string) => new Date(iso).toLocaleDateString("en-US", { timeZone: tz, month: "short", day: "numeric", year: "numeric" });

/** Survey results. Owners and managers see the whole salon with client names; everyone else sees their own stylist answers, without names. */
export default async function FeedbackPage({ searchParams }: { searchParams: Promise<{ days?: string; staff?: string }> }) {
  const ctx = await getContext();
  const sp = await searchParams;
  const days = RANGES.find((d) => String(d) === sp.days) ?? 90;
  const { from, to } = rangeFor(days);
  const manager = managesTeam(ctx.staff.role);
  const tz = ctx.business.timezone;
  const enabled = surveySettings(ctx.business.survey_settings).enabled;

  const header = (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold">Client feedback</h1>
        <p className="text-sm text-muted">{manager ? "What clients said in their surveys about the salon, the stylists and their visits." : "What your clients said about their time with you. Names aren't shown, so answers stay honest."}</p>
      </div>
      <form className="flex flex-wrap items-center gap-2 text-sm" action="/app/feedback">
        <select name="days" defaultValue={String(days)} aria-label="Date range" className="rounded-xl border border-line bg-surface px-3 py-2">
          {RANGES.map((d) => <option key={d} value={d}>Last {d === 365 ? "12 months" : `${d} days`}</option>)}
        </select>
        {manager && <StaffSelect ctx={ctx} value={sp.staff} />}
        <button className="rounded-full border border-line px-3 py-2 font-semibold">Go</button>
      </form>
    </header>
  );

  if (!manager) {
    const { data } = await ctx.supabase.rpc("my_survey_feedback", { p_business: ctx.business.id, p_from: from, p_to: to });
    const rows = (data ?? []) as { completed_at: string; services: string | null; stylist_score: number | null; answers: Answers; questions: Question[] }[];
    const resps: Resp[] = rows.map((r) => ({ answers: r.answers, questions: r.questions, stylistScore: r.stylist_score }));
    const h = headline(resps, 0);
    const stats = questionStats(resps, { stylist: "you" });
    return (
      <StaffShell current="/app/feedback">
        <main className="mx-auto max-w-4xl space-y-5 px-4 py-5">
          {header}
          {!rows.length ? <Empty enabled={enabled} manager={false} /> : (
            <>
              <section className="grid gap-3 sm:grid-cols-3">
                <Stat label="Surveys about you" value={String(h.completed)} />
                <Stat label="Your overall score" value={h.stylist === null ? "—" : `${h.stylist} of 5`} />
                <Stat label="Would book with you again" value={h.again === null ? "—" : `${h.again}%`} />
              </section>
              <Questions stats={stats} />
              <section className="space-y-2">
                <h2 className="font-semibold">Recent surveys</h2>
                <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
                  {rows.slice(0, 50).map((r, i) => (
                    <li key={i} className="p-3 text-sm">
                      <p className="text-xs text-muted">{fmtDay(r.completed_at, tz)}{r.services ? ` · ${r.services}` : ""}{r.stylist_score ? ` · ${r.stylist_score} of 5` : ""}</p>
                      {Object.entries(r.answers).filter(([, v]) => typeof v === "string" && v.length > 20).map(([k, v]) => <p key={k} className="mt-1">&ldquo;{String(v)}&rdquo;</p>)}
                    </li>
                  ))}
                </ul>
              </section>
            </>
          )}
        </main>
      </StaffShell>
    );
  }

  let doneQ = ctx.supabase.from("survey_responses").select("id,staff_id,client_id,completed_at,answers,questions,salon_score,stylist_score,nps,contact_ok,reward,vars,clients(first_name,last_name)").eq("business_id", ctx.business.id).eq("status", "completed").gte("completed_at", from).order("completed_at", { ascending: false }).limit(1000);
  let sentQ = ctx.supabase.from("survey_responses").select("id", { count: "exact", head: true }).eq("business_id", ctx.business.id).gte("sent_at", from);
  if (sp.staff) { doneQ = doneQ.eq("staff_id", sp.staff); sentQ = sentQ.eq("staff_id", sp.staff); }
  const [{ data: done }, { count: sent }, { data: staff }] = await Promise.all([doneQ, sentQ, ctx.supabase.from("staff").select("id,display_name").eq("business_id", ctx.business.id)]);
  const names = new Map((staff ?? []).map((s) => [s.id as string, s.display_name as string]));
  const rows = done ?? [];
  const resps = (list: typeof rows): Resp[] => list.map((r) => ({ answers: r.answers as Answers, questions: r.questions as Question[], salonScore: r.salon_score, stylistScore: r.stylist_score, nps: r.nps }));
  const h = headline(resps(rows), sent ?? 0);
  const stats = questionStats(resps(rows), { salon: ctx.business.name, stylist: sp.staff ? names.get(sp.staff)?.split(" ")[0] : undefined });
  const byStaff = [...new Set(rows.map((r) => r.staff_id as string | null))].map((id) => ({ id, name: id ? names.get(id) ?? "Former team member" : "No stylist", h: headline(resps(rows.filter((r) => r.staff_id === id)), 0) })).sort((a, b) => b.h.completed - a.h.completed);

  return (
    <StaffShell current="/app/feedback">
      <main className="mx-auto max-w-5xl space-y-5 px-4 py-5">
        {header}
        {!rows.length ? <Empty enabled={enabled} manager sent={sent ?? 0} /> : (
          <>
            <Headlines h={h} />
            {!sp.staff && byStaff.length > 1 && (
              <section className="space-y-2">
                <h2 className="font-semibold">By stylist</h2>
                <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
                  <table className="w-full min-w-[32rem] text-sm">
                    <thead className="text-left text-xs text-muted"><tr className="border-b border-line"><th className="p-2.5 font-medium">Stylist</th><th className="p-2.5 text-right font-medium">Surveys</th><th className="p-2.5 text-right font-medium">Stylist score</th><th className="p-2.5 text-right font-medium">Would rebook</th><th className="p-2.5 text-right font-medium">Recommend (NPS)</th></tr></thead>
                    <tbody>
                      {byStaff.map((s) => (
                        <tr key={s.id ?? "none"} className="border-b border-line last:border-0">
                          <td className="p-2.5">{s.id ? <Link className="underline" href={`/app/feedback?days=${days}&staff=${s.id}`}>{s.name}</Link> : s.name}</td>
                          <td className="p-2.5 text-right tabular-nums">{s.h.completed}</td>
                          <td className="p-2.5 text-right tabular-nums">{s.h.stylist ?? "—"}</td>
                          <td className="p-2.5 text-right tabular-nums">{s.h.again === null ? "—" : `${s.h.again}%`}</td>
                          <td className="p-2.5 text-right tabular-nums">{s.h.nps ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
            <Questions stats={stats} />
            <section className="space-y-2">
              <h2 className="font-semibold">Recent surveys</h2>
              <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
                {rows.slice(0, 60).map((r) => {
                  const c = r.clients as unknown as { first_name: string; last_name: string | null } | null;
                  const a = r.answers as Answers;
                  const texts = (r.questions as Question[]).filter((q) => q.type === "text" && typeof a[q.key] === "string");
                  const low = [r.salon_score, r.stylist_score].some((x) => x !== null && x <= 2);
                  return (
                    <li key={r.id} className={`p-3 text-sm ${low ? "border-l-4 border-l-amber-500" : ""}`}>
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="font-semibold">{r.client_id ? <Link className="underline" href={`/app/clients/${r.client_id}`}>{[c?.first_name, c?.last_name].filter(Boolean).join(" ") || "Client"}</Link> : "Client"}<span className="font-normal text-muted"> · {names.get(r.staff_id as string) ?? "—"} · {fmtDay(r.completed_at as string, tz)}</span></span>
                        <span className="text-xs tabular-nums">Salon {r.salon_score ?? "—"}/5 · Stylist {r.stylist_score ?? "—"}/5 · Recommend {r.nps ?? "—"}/10</span>
                      </div>
                      {texts.map((q) => <p key={q.key} className="mt-1"><span className="text-muted">{q.label.replace(/\{stylist\}/g, "the stylist").replace(/\{salon\}/g, "the salon")}</span> &ldquo;{String(a[q.key])}&rdquo;</p>)}
                      <p className="mt-1 text-xs text-muted">{r.contact_ok === true ? "OK to contact them" : r.contact_ok === false ? "Prefers not to be contacted" : ""}{(r.reward as { label?: string } | null)?.label ? `${r.contact_ok !== null ? " · " : ""}Got ${(r.reward as { label: string }).label}` : ""}</p>
                    </li>
                  );
                })}
              </ul>
            </section>
          </>
        )}
      </main>
    </StaffShell>
  );
}

async function StaffSelect({ ctx, value }: { ctx: Awaited<ReturnType<typeof getContext>>; value?: string }) {
  const { data } = await ctx.supabase.from("staff").select("id,display_name,active").eq("business_id", ctx.business.id).order("display_name");
  return (
    <select name="staff" defaultValue={value ?? ""} aria-label="Stylist" className="rounded-xl border border-line bg-surface px-3 py-2">
      <option value="">Everyone</option>
      {(data ?? []).map((s) => <option key={s.id} value={s.id}>{s.display_name}{s.active ? "" : " (former)"}</option>)}
    </select>
  );
}

function Empty({ enabled, manager, sent = 0 }: { enabled: boolean; manager: boolean; sent?: number }) {
  return (
    <p className="rounded-2xl border border-line bg-surface p-4 text-sm text-muted">
      {!enabled ? <>Client surveys are off.{manager && <> Turn them on in <Link className="font-semibold underline" href="/app/settings/surveys">Settings → Surveys</Link>.</>}</> : sent ? `${sent} sent; none finished yet for these dates.` : "No finished surveys for these dates yet."}
    </p>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      {sub && <p className="text-xs text-muted">{sub}</p>}
    </div>
  );
}

function Headlines({ h }: { h: Headline }) {
  return (
    <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <Stat label="Finished" value={String(h.completed)} sub={h.rate === null ? undefined : `${h.rate}% of ${h.sent} sent`} />
      <Stat label="Salon score" value={h.salon === null ? "—" : `${h.salon} of 5`} />
      <Stat label="Stylist score" value={h.stylist === null ? "—" : `${h.stylist} of 5`} />
      <Stat label="Recommend (NPS)" value={h.nps === null ? "—" : String(h.nps)} sub="−100 to 100; above 50 is excellent" />
      <Stat label="Will be back" value={h.back === null ? "—" : `${h.back}%`} />
    </section>
  );
}

function Questions({ stats }: { stats: QuestionStat[] }) {
  const groups = [["salon", "The salon"], ["stylist", "Stylist"], ["overall", "Overall experience"]] as const;
  return (
    <>
      {groups.map(([key, title]) => {
        const list = stats.filter((s) => s.section === key && s.type !== "text");
        const texts = stats.filter((s) => s.section === key && s.type === "text" && s.texts.length);
        if (!list.length && !texts.length) return null;
        return (
          <section key={key} className="space-y-2">
            <h2 className="font-semibold">{title}</h2>
            <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
              {list.map((s) => (
                <li key={s.key} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                  <span className="min-w-48 flex-1">{s.label}<span className="block text-xs text-muted">{s.count} answered{s.na ? ` · ${s.na} said it didn't apply` : ""}</span></span>
                  {s.type === "rating" ? <Bar value={s.avg} /> : s.type === "nps" ? <span className="font-semibold tabular-nums">NPS {s.avg ?? "—"}</span> : (
                    <span className="flex flex-wrap justify-end gap-1.5 text-xs">
                      {s.dist.filter((d) => d.count).map((d) => <span key={d.answer} className="rounded-full bg-background px-2 py-1">{d.answer}: <strong>{s.count ? Math.round((d.count / s.count) * 100) : 0}%</strong></span>)}
                    </span>
                  )}
                </li>
              ))}
            </ul>
            {texts.map((t) => (
              <details key={t.key} className="rounded-2xl border border-line bg-surface p-3 text-sm">
                <summary className="cursor-pointer font-semibold">{t.label} <span className="font-normal text-muted">({t.texts.length})</span></summary>
                <ul className="mt-2 space-y-1.5">{t.texts.slice(0, 30).map((x, i) => <li key={i}>&ldquo;{x}&rdquo;</li>)}</ul>
              </details>
            ))}
          </section>
        );
      })}
    </>
  );
}

function Bar({ value }: { value: number | null }) {
  if (value === null) return <span className="text-muted">—</span>;
  const tone = value >= 4 ? "bg-emerald-600" : value >= 3 ? "bg-amber-500" : "bg-red-600";
  return (
    <span className="flex items-center gap-2">
      <span className="h-2 w-24 overflow-hidden rounded-full bg-line" aria-hidden><span className={`block h-full ${tone}`} style={{ width: `${(value / 5) * 100}%` }} /></span>
      <span className="w-14 text-right font-semibold tabular-nums">{value} / 5</span>
    </span>
  );
}
