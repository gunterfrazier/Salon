import Link from "next/link";
import { StaffShell } from "@/components/StaffShell";
import { requirePermission } from "@/lib/context";
import { fillLabel, SECTIONS, surveyFor } from "@/lib/surveys/questions";
import { rewardLabel } from "@/lib/surveys/server";
import { surveySettings } from "@/lib/surveys/settings";
import TakeSurvey from "../../../../q/[token]/TakeSurvey";

export const metadata = { title: "Survey preview" };
export const dynamic = "force-dynamic";

/** The saved survey as a client sees it (a quiet visit, so every question shows). Nothing is saved. */
export default async function SurveyPreview() {
  const ctx = await requirePermission("settings.messages");
  const s = surveySettings(ctx.business.survey_settings);
  const { data: me } = await ctx.supabase.from("staff").select("display_name").eq("id", ctx.staff.id).single();
  const v = { salon: ctx.business.name, stylist: (me?.display_name as string | undefined)?.split(" ")[0] ?? "Sam", services: "Haircut and style" };
  const questions = surveyFor(s.questions, { quiet: true }).map((q) => ({ ...q, label: fillLabel(q.label, v) }));
  const sections = SECTIONS.filter((x) => questions.some((q) => q.section === x.key)).map((x) => ({ key: x.key, title: x.key === "stylist" ? `Your stylist, ${v.stylist}` : x.title, intro: fillLabel(x.intro, v) }));
  return (
    <StaffShell current="/app/settings/surveys">
      <div className="mx-auto max-w-lg px-4 py-5">
        <p className="rounded-xl border border-line bg-surface p-3 text-sm">Preview: this is what clients see (saved settings, shown as a quiet visit so every question appears). Nothing you tap is saved. <Link href="/app/settings/surveys" className="font-semibold underline">Back to settings</Link></p>
        <TakeSurvey preview token="" firstName="Alex" welcome={s.questions.welcome} reward={await rewardLabel(ctx.supabase, s)} services={v.services} stylist={v.stylist} sections={sections} questions={questions} saved={{}} reviewToken={null} />
      </div>
    </StaffShell>
  );
}
