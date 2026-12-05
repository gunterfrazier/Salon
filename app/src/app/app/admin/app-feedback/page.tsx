import Link from "next/link";
import { notFound } from "next/navigation";
import { StaffShell } from "@/components/StaffShell";
import { getContext } from "@/lib/context";
import { isPlatformAdmin } from "@/lib/platform/salons";
import { BANK, type Answers } from "@/lib/surveys/questions";
import { questionStats } from "@/lib/surveys/summary";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata = { title: "App feedback" };
export const dynamic = "force-dynamic";

const RANGES = [30, 90, 365] as const;
const APP = BANK.filter((q) => q.section === "app");

function since(days: number) {
  return new Date(Date.now() - days * 86_400_000).toISOString();
}

/** Chairvana only: what clients said about booking, reminders, checkout and the app, from every salon's surveys. */
export default async function AppFeedbackPage({ searchParams }: { searchParams: Promise<{ days?: string; salon?: string }> }) {
  const ctx = await getContext();
  if (!isPlatformAdmin(ctx.user.email)) notFound();
  const sp = await searchParams;
  const days = RANGES.find((d) => String(d) === sp.days) ?? 90;
  const db = createAdminClient();
  let q = db.from("app_feedback").select("answers,created_at,business_id").gte("created_at", since(days)).order("created_at", { ascending: false }).limit(5000);
  if (sp.salon) q = q.eq("business_id", sp.salon);
  const [{ data }, { data: salons }] = await Promise.all([q, db.from("businesses").select("id,name").order("name")]);
  const rows = data ?? [];
  const names = new Map((salons ?? []).map((s) => [s.id as string, s.name as string]));
  const resps = rows.map((r) => ({ answers: r.answers as Answers, questions: APP }));
  const stats = questionStats(resps, { salon: "the salon" }, ["app"]);
  const online = resps.filter((r) => r.answers.a_how === "Online or in the app");
  const offline = resps.filter((r) => r.answers.a_how && r.answers.a_how !== "Online or in the app");
  const avgOf = (list: typeof resps, key: string) => {
    const n = list.map((r) => r.answers[key]).filter((v): v is number => typeof v === "number");
    return n.length ? Math.round((n.reduce((a, b) => a + b, 0) / n.length) * 10) / 10 : null;
  };
  const ideas = rows.filter((r) => typeof (r.answers as Answers).a_better === "string").slice(0, 100);
  const bySalon = [...new Set(rows.map((r) => r.business_id as string))].map((id) => {
    const list = resps.filter((_, i) => rows[i].business_id === id);
    return { id, name: names.get(id) ?? "Removed salon", n: list.length, overall: avgOf(list, "a_overall"), checkout: avgOf(list, "a_checkout"), booking: avgOf(list, "a_booking") };
  }).sort((a, b) => b.n - a.n);

  return (
    <StaffShell current="/app/admin">
      <main className="mx-auto max-w-5xl space-y-5 px-4 py-5">
        <nav><Link href="/app/admin" className="text-sm font-semibold underline">Platform</Link></nav>
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">App feedback</h1>
            <p className="text-sm text-muted">The booking-and-app section of client surveys, from every salon. Salons never see these answers, and no client details are kept with them.</p>
          </div>
          <form className="flex flex-wrap gap-2 text-sm" action="/app/admin/app-feedback">
            <select name="days" defaultValue={String(days)} aria-label="Date range" className="rounded-xl border border-line bg-surface px-3 py-2">{RANGES.map((d) => <option key={d} value={d}>Last {d === 365 ? "12 months" : `${d} days`}</option>)}</select>
            <select name="salon" defaultValue={sp.salon ?? ""} aria-label="Salon" className="rounded-xl border border-line bg-surface px-3 py-2"><option value="">All salons</option>{(salons ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
            <button className="rounded-full border border-line px-3 py-2 font-semibold">Go</button>
          </form>
        </header>

        {!rows.length ? <p className="rounded-2xl border border-line bg-surface p-4 text-sm text-muted">No app feedback for these dates yet.</p> : (
          <>
            <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[["Responses", String(rows.length)], ["App overall", fmt(avgOf(resps, "a_overall"))], ["Online booking ease", fmt(avgOf(online, "a_booking"))], ["Checkout ease", fmt(avgOf(resps, "a_checkout"))]].map(([l, v]) => (
                <div key={l} className="rounded-2xl border border-line bg-surface p-4"><p className="text-sm text-muted">{l}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{v}</p></div>
              ))}
            </section>
            <section className="space-y-2">
              <h2 className="font-semibold">Questions</h2>
              <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
                {stats.filter((s) => s.type !== "text").map((s) => (
                  <li key={s.key} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                    <span className="min-w-48 flex-1">{s.label}<span className="block text-xs text-muted">{s.count} answered{s.na ? ` · ${s.na} said it didn't apply` : ""}</span></span>
                    {s.type === "rating" ? <span className="font-semibold tabular-nums">{fmt(s.avg)}</span> : (
                      <span className="flex flex-wrap justify-end gap-1.5 text-xs">{s.dist.filter((d) => d.count).map((d) => <span key={d.answer} className="rounded-full bg-background px-2 py-1">{d.answer}: <strong>{Math.round((d.count / s.count) * 100)}%</strong></span>)}</span>
                    )}
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted">Booked online: messages {fmt(avgOf(online, "a_messages"))}, checkout {fmt(avgOf(online, "a_checkout"))}. Booked another way: messages {fmt(avgOf(offline, "a_messages"))}, checkout {fmt(avgOf(offline, "a_checkout"))}.</p>
            </section>
            {!sp.salon && bySalon.length > 1 && (
              <section className="space-y-2">
                <h2 className="font-semibold">By salon</h2>
                <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
                  <table className="w-full min-w-[30rem] text-sm">
                    <thead className="text-left text-xs text-muted"><tr className="border-b border-line"><th className="p-2.5 font-medium">Salon</th><th className="p-2.5 text-right font-medium">Responses</th><th className="p-2.5 text-right font-medium">App overall</th><th className="p-2.5 text-right font-medium">Booking</th><th className="p-2.5 text-right font-medium">Checkout</th></tr></thead>
                    <tbody>{bySalon.map((s) => <tr key={s.id} className="border-b border-line last:border-0"><td className="p-2.5"><Link className="underline" href={`/app/admin/app-feedback?days=${days}&salon=${s.id}`}>{s.name}</Link></td><td className="p-2.5 text-right tabular-nums">{s.n}</td><td className="p-2.5 text-right tabular-nums">{fmt(s.overall)}</td><td className="p-2.5 text-right tabular-nums">{fmt(s.booking)}</td><td className="p-2.5 text-right tabular-nums">{fmt(s.checkout)}</td></tr>)}</tbody>
                  </table>
                </div>
              </section>
            )}
            <section className="space-y-2">
              <h2 className="font-semibold">Ideas to make it better <span className="font-normal text-muted">({ideas.length})</span></h2>
              <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
                {ideas.map((r, i) => (
                  <li key={i} className="p-3 text-sm">
                    <p>&ldquo;{String((r.answers as Answers).a_better)}&rdquo;</p>
                    <p className="mt-1 text-xs text-muted">{names.get(r.business_id as string) ?? "Removed salon"} · {new Date(r.created_at as string).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}{typeof (r.answers as Answers).a_how === "string" ? ` · booked: ${(r.answers as Answers).a_how}` : ""}</p>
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

const fmt = (v: number | null) => (v === null ? "—" : `${v} / 5`);
