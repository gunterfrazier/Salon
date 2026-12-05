import { notFound } from "next/navigation";
import SiteFooter from "@/components/SiteFooter";
import { fillLabel, SECTIONS, type Answers, type Question } from "@/lib/surveys/questions";
import { createAdminClient } from "@/lib/supabase/admin";
import TakeSurvey from "./TakeSurvey";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tell us about your visit", robots: { index: false, follow: false } };

interface Vars { salon: string; stylist: string; services: string; firstName: string; welcome: string; reward: string; reviewToken: string | null }

export default async function SurveyPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[0-9a-f]{64}$/.test(token)) notFound();
  const db = createAdminClient();
  const { data: r } = await db.from("survey_responses").select("id,status,questions,vars,answers,expires_at,opened_at,reward,businesses(name,slug,logo_url)").eq("token", token).maybeSingle();
  if (!r) notFound();
  if (!r.opened_at) await db.from("survey_responses").update({ opened_at: new Date().toISOString() }).eq("id", r.id);
  const v = (r.vars ?? {}) as Vars;
  const biz = r.businesses as unknown as { name: string; slug: string | null; logo_url: string | null } | null;
  const closed = r.status !== "completed" && new Date(r.expires_at) < new Date();
  const fill = (s: string) => fillLabel(s, v);
  const questions = (r.questions as Question[]).map((q) => ({ ...q, label: fill(q.label) }));
  const sections = SECTIONS.filter((s) => questions.some((q) => q.section === s.key)).map((s) => ({ key: s.key, title: s.key === "stylist" && v.stylist ? `Your stylist, ${v.stylist}` : s.title, intro: fill(s.intro) }));

  return (
    <>
      <main className="mx-auto max-w-lg px-4 py-8">
        <p className="text-center text-sm text-muted">{biz?.name ?? v.salon}</p>
        {r.status === "completed" ? (
          <Done reward={(r.reward as { label?: string; code?: string } | null) ?? null} reviewToken={v.reviewToken} />
        ) : closed ? (
          <p className="mt-8 rounded-2xl border border-line bg-surface p-5 text-center">This survey has closed. Thank you for visiting!</p>
        ) : (
          <TakeSurvey token={token} firstName={v.firstName} welcome={v.welcome} reward={v.reward} services={v.services} stylist={v.stylist} sections={sections} questions={questions} saved={(r.answers ?? {}) as Answers} reviewToken={v.reviewToken} />
        )}
      </main>
      <SiteFooter />
    </>
  );
}

function Done({ reward, reviewToken }: { reward: { label?: string; code?: string } | null; reviewToken: string | null }) {
  return (
    <section className="mt-8 space-y-4 rounded-2xl border border-line bg-surface p-5 text-center">
      <h1 className="font-display text-3xl">Thank you!</h1>
      <p>Your answers are in.{reward?.label ? ` Your thank-you, ${reward.label}, is saved to your account at the salon.` : ""}</p>
      {reward?.code && <p>Gift card code: <span className="font-mono text-lg font-semibold tracking-wider">{reward.code}</span></p>}
      {reviewToken && <p className="text-sm text-muted">Want to share a public review too? <a className="font-semibold text-foreground underline" href={`/r/${reviewToken}`}>Rate your visit</a></p>}
    </section>
  );
}
