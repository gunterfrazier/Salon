import { StaffShell } from "@/components/StaffShell";
import { requirePermission } from "@/lib/context";
import { surveySettings } from "@/lib/surveys/settings";
import SurveyBuilder from "./SurveyBuilder";

export const metadata = { title: "Surveys" };
export const dynamic = "force-dynamic";

export default async function SurveysPage() {
  const ctx = await requirePermission("settings.messages");
  const [{ data: services }, { data: products }] = await Promise.all([
    ctx.supabase.from("services").select("id,name,price_cents,is_add_on").eq("business_id", ctx.business.id).eq("archived", false).order("name"),
    ctx.supabase.from("products").select("id,name,price_cents").eq("business_id", ctx.business.id).eq("archived", false).order("name").limit(500),
  ]);
  return (
    <StaffShell current="/app/settings/surveys">
      <main className="mx-auto max-w-3xl space-y-5 px-4 py-5">
        <header>
          <h1 className="text-2xl font-semibold">Client surveys</h1>
          <p className="text-sm text-muted">A short survey after visits: the salon, the stylist and the overall visit. You see the salon and visit answers; stylist answers also show in evaluations. Questions about booking and the app go to Chairvana.</p>
        </header>
        <SurveyBuilder
          initial={surveySettings(ctx.business.survey_settings)}
          services={(services ?? []).map((s) => ({ id: s.id as string, name: s.name as string, addOn: !!s.is_add_on, cents: (s.price_cents as number) ?? 0 }))}
          products={(products ?? []).map((p) => ({ id: p.id as string, name: p.name as string, cents: (p.price_cents as number) ?? 0 }))}
          salon={ctx.business.name}
        />
      </main>
    </StaffShell>
  );
}
