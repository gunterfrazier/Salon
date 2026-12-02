import Link from "next/link";
import { redirect } from "next/navigation";
import { StaffShell } from "@/components/StaffShell";
import { navFor, permissionsFor, roleLabel, type Role } from "@/lib/auth/permissions";
import { getContext } from "@/lib/context";
import { FEATURES, PROFILES, featureForPath, trimPermissions } from "@/lib/features/catalog";
import { setupFacts } from "@/lib/features/facts";
import { canOpenBooking, outstanding } from "@/lib/features/readiness";
import { mergeMethods } from "@/lib/payments/settings";
import { TIMEZONES } from "@/lib/platform/salons";
import { rolloutFor } from "@/lib/rollout";
import { ensureOnboarding, loadOnboarding } from "@/lib/setup/onboarding";
import { isStep, previousStep, STEPS, stepsFor, type StepKey } from "@/lib/setup/steps";
import { createAdminClient } from "@/lib/supabase/admin";
import { cleanWalkinSettings } from "@/lib/walkins/engine";
import PaymentSettings from "../settings/payments/PaymentSettings";
import BrandingForm from "../settings/salon/BrandingForm";
import SalonProfileForm from "../settings/salon/SalonProfileForm";
import { loadSalonForms } from "../settings/salon/load";
import ServicesEditor from "../settings/services/ServicesEditor";
import { loadServicesEditor } from "../settings/services/load";
import { ClientChoicesForm, InviteForm, LaunchPanel, LocationForm, OperationsForm, ProvidersForm, SeenMarker, StepFooter, StepList, TimezoneForm, TypeStep, WeeklyHoursForm } from "./SetupParts";
import { BookingPreview } from "./BookingPreview";

export const metadata = { title: "Set up your salon" };
export const dynamic = "force-dynamic";

const INTRO: Record<StepKey, string> = {
  type: "Pick what fits. It decides which tools your team sees; you can change it any time.",
  profile: "How your salon shows up to clients: name, contact details, logo, cover photo and color.",
  services: "Check your starter prices and times, your hours, and who takes appointments.",
  team: "Invite the people you work with and choose what they do.",
  client: "Deposits, reminders and how clients pay. Anything here can wait.",
  review: "Check what your team and clients will see, then launch.",
};

/** The owner's setup wizard: resumable on any device, every step saved to the salon right away. */
export default async function SetupPage({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  const ctx = await getContext();
  if (ctx.staff.role !== "owner") redirect("/app/today?denied=1");
  const db = createAdminClient();
  const [enabled, existing] = await Promise.all([rolloutFor("onboarding_wizard", ctx.business.id, db), loadOnboarding(db, ctx.business.id)]);
  if (!enabled) {
    return (
      <StaffShell current="/app/setup">
        <main className="mx-auto max-w-2xl space-y-3 px-4 py-8">
          <h1 className="text-2xl font-bold">Salon setup</h1>
          <p className="text-muted">Guided setup isn&apos;t open for your salon yet. Everything you need is in Settings, and you can choose features under <Link href="/app/settings/features" className="underline">Settings → Features</Link>.</p>
        </main>
      </StaffShell>
    );
  }
  // An existing salon can run setup as an optional review.
  const ob = existing ?? (await ensureOnboarding(db, ctx.business.id, { userId: ctx.user.id }));
  const sp = await searchParams;
  const list = stepsFor(ob.draft);
  const step: StepKey = isStep(sp.step) && list.includes(sp.step) ? sp.step : ob.step;
  const back = previousStep(ob.draft, step);
  const steps = STEPS.filter((s) => list.includes(s.key)).map((s) => ({
    key: s.key,
    label: s.short,
    state: (ob.draft.done?.includes(s.key) ? "done" : ob.draft.skipped?.includes(s.key) ? "skipped" : "todo") as "done" | "skipped" | "todo",
  }));
  const title = STEPS.find((s) => s.key === step)!.label;

  return (
    <StaffShell current="/app/setup">
      {!ob.draft.seen && <SeenMarker />}
      <div className="mx-auto max-w-3xl space-y-4 px-4 pt-6">
        <p className="text-sm text-muted">Set up {ctx.business.name} · step {list.indexOf(step) + 1} of {list.length}</p>
        <StepList steps={steps} current={step} />
        <h1 className="text-2xl font-bold">{title}</h1>
        <p className="text-muted">{INTRO[step]}</p>
      </div>
      <div className="mx-auto max-w-3xl px-4 py-4">{await stepBody(step, back)}</div>
    </StaffShell>
  );

  async function stepBody(step: StepKey, back: string | null) {
    switch (step) {
      case "type": {
        const features = FEATURES.map((f) => ({ key: f.key as string, label: f.label as string, hint: f.hint as string }));
        const profiles = (Object.entries(PROFILES) as [keyof typeof PROFILES, (typeof PROFILES)[keyof typeof PROFILES]][]).map(([key, p]) => ({ key, label: p.label, description: p.description, on: p.on as string[], suggested: p.suggested as string[] }));
        const chosen = ob.draft.profile ?? ctx.business.setup_profile ?? null;
        return <TypeStep profiles={profiles} features={features} initial={chosen} initialOn={chosen && !ctx.legacyFeatures ? [...ctx.features] : null} teamOptIn={!!ob.draft.teamOptIn} />;
      }
      case "profile": {
        const { profile, brand } = await loadSalonForms(ctx);
        return (
          <div className="space-y-4 pb-28">
            <div className="-mx-4"><SalonProfileForm {...profile} /></div>
            <TimezoneForm value={ctx.business.timezone} zones={TIMEZONES.map(([v, l]) => [v, l] as [string, string])} />
            <div className="-mx-4"><BrandingForm {...brand} /></div>
            <StepFooter step="profile" back={back} />
          </div>
        );
      }
      case "services": {
        const [editor, { data: b }, { data: people }] = await Promise.all([
          loadServicesEditor(ctx),
          db.from("businesses").select("business_hours,walkin_settings").eq("id", ctx.business.id).single(),
          db.from("staff").select("id,display_name,role,bookable").eq("business_id", ctx.business.id).eq("active", true).is("suspended_at", null).order("sort"),
        ]);
        const mode = cleanWalkinSettings(b?.walkin_settings).mode;
        return (
          <div className="space-y-4 pb-28">
            <OperationsForm initial={mode === "only" ? "walkins" : mode === "both" ? "mixed" : "appointments"} />
            <WeeklyHoursForm initial={(b?.business_hours ?? {}) as Record<string, [string, string] | null>} />
            <ProvidersForm me={ctx.staff.id} people={(people ?? []).map((p) => ({ id: p.id as string, name: p.display_name as string, role: p.role as string, bookable: !!p.bookable }))} />
            <div className="-mx-4"><ServicesEditor {...editor} /></div>
            <StepFooter step="services" back={back} />
          </div>
        );
      }
      case "team": {
        const [{ data: svcs }, { data: team }] = await Promise.all([
          db.from("services").select("id,name").eq("business_id", ctx.business.id).eq("archived", false).order("sort"),
          db.from("staff").select("id,display_name,role,email").eq("business_id", ctx.business.id).eq("active", true).order("created_at"),
        ]);
        const multi = (ob.draft.profile ?? ctx.business.setup_profile) === "multi";
        return (
          <div className="space-y-4 pb-28">
            <section className="rounded-2xl border border-line bg-surface p-4">
              <h2 className="text-lg font-semibold">On the team</h2>
              <ul className="mt-2 space-y-1 text-sm">
                {(team ?? []).map((t) => <li key={t.id}><strong>{t.display_name}</strong> · {roleLabel(t.role as string)}{t.email ? ` · ${t.email}` : ""}</li>)}
              </ul>
              <p className="mt-2 text-sm text-muted">Roles, permissions and each person&apos;s services and hours: <Link href="/app/team" className="underline">Team</Link>.</p>
            </section>
            <InviteForm services={(svcs ?? []).map((s) => ({ id: s.id as string, name: s.name as string }))} />
            {multi && <LocationForm added={Object.keys(ob.draft.locations ?? {})} />}
            <StepFooter step="team" back={back} canSkip />
          </div>
        );
      }
      case "client": {
        return (
          <div className="space-y-4 pb-28">
            <ClientChoicesForm initial={{ deposits: ctx.has("deposits"), reminders: ctx.has("reminders"), waitlist: ctx.has("waitlist") }} />
            {ctx.has("deposits") && (
              <section className="space-y-2">
                <h2 className="text-lg font-semibold">How clients pay deposits</h2>
                <PaymentSettings methods={mergeMethods(ctx.business.payment_methods)} />
                <p className="text-sm text-muted">Amounts and cancellation rules: <Link href="/app/settings/policies" className="underline">Policies</Link>.</p>
              </section>
            )}
            <section className="space-y-2 rounded-2xl border border-line bg-surface p-4">
              <h2 className="text-lg font-semibold">Can wait</h2>
              <ul className="list-disc space-y-1 pl-5 text-sm">
                <li><Link href="/app/settings/notifications" className="underline">Messages</Link>: confirmation and reminder wording, quiet hours and channels.</li>
                <li><Link href="/app/clients/import" className="underline">Import clients</Link> from a spreadsheet.</li>
                <li><Link href="/app/settings/store" className="underline">Online store and Shopify</Link>, if you sell products.</li>
              </ul>
            </section>
            <StepFooter step="client" back={back} canSkip />
          </div>
        );
      }
      case "review": {
        const facts = await setupFacts(db, ctx.business.id);
        const { data: b } = await db.from("businesses").select("slug,status").eq("id", ctx.business.id).single();
        const wantsBooking = ob.draft.wantsBooking ?? ctx.has("online_booking");
        const open = outstanding(wantsBooking ? new Set([...ctx.features, "online_booking" as const]) : ctx.features, facts);
        const ready = canOpenBooking(new Set([...ctx.features, "online_booking" as const]), facts) && b?.status === "approved";
        const roles: Role[] = ctx.has("team") ? ["owner", "manager", "stylist", "front_desk"] : ["owner"];
        const menus = roles.map((role) => ({
          role,
          labels: navFor(trimPermissions(permissionsFor(role, {}), ctx.features, role)).filter((l) => {
            const f = featureForPath(l.href);
            return !f || ctx.has(f);
          }).map((l) => l.label),
        }));
        return (
          <div className="space-y-4 pb-10">
            <section className="space-y-2 rounded-2xl border border-line bg-surface p-4" aria-labelledby="todo-title">
              <h2 id="todo-title" className="text-lg font-semibold">Still to do</h2>
              {open.length === 0 && b?.status === "approved" ? <p className="text-sm">Nothing. You&apos;re ready.</p> : (
                <ul className="space-y-1 text-sm">
                  {b?.status !== "approved" && <li>Your salon is waiting for approval.</li>}
                  {open.map((r) => <li key={r.feature + r.key}><Link href={r.href} className="underline">{r.label}</Link></li>)}
                </ul>
              )}
              {facts.walkinsOnly && b?.slug && <p className="text-sm">Walk-ins only: clients join the line at <Link href={`/s/${b.slug}/line`} className="underline">your line page</Link>.</p>}
            </section>
            <div className="grid gap-4 md:grid-cols-2">
              <section className="space-y-2 rounded-2xl border border-line bg-surface p-4" aria-labelledby="menus-title">
                <h2 id="menus-title" className="text-lg font-semibold">What your team sees</h2>
                {menus.map((m) => (
                  <div key={m.role}>
                    <h3 className="text-sm font-semibold">{roleLabel(m.role)}</h3>
                    <p className="text-sm text-muted">{m.labels.join(" · ")}</p>
                  </div>
                ))}
                <p className="text-sm text-muted">Change features any time in <Link href="/app/settings/features" className="underline">Settings → Features</Link>.</p>
              </section>
              <BookingPreview />
            </div>
            <LaunchPanel ready={ready} launched={ctx.has("online_booking")} finished={!!ob.completedAt} wantsBooking={wantsBooking} />
          </div>
        );
      }
    }
  }
}
