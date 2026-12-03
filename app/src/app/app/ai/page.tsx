import Link from "next/link";
import When from "@/components/When";
import { StaffPageHeader } from "@/components/StaffPageHeader";
import { StaffShell } from "@/components/StaffShell";
import { loadDailyEvidence } from "@/lib/ai/evidence";
import { openAIConfig } from "@/lib/ai/openai";
import { draftActivity, pilotEnabled } from "@/lib/ai/pilot";
import { AI_TASKS, canUseTask, isAiTask, type AiTask } from "@/lib/ai/tasks";
import { requirePermission } from "@/lib/context";
import { loadPublicServices } from "@/lib/data/public-booking";
import { money } from "@/lib/format";
import { addDays, todayIn, zoneLabel } from "@/lib/time/zone";
import { DraftForm, OpeningForm, PilotControl } from "./AiTools";

export const metadata = { title: "AI tools" };
export const dynamic = "force-dynamic";

const panel = "space-y-3 rounded-2xl border border-line bg-surface p-4 sm:p-5";
const outcomes = { started: "Started", ready: "Draft ready", handoff: "Staff handoff", unavailable: "Unavailable" } as const;

export default async function AiPage() {
  const ctx = await requirePermission("ai.use");
  const { id, timezone } = ctx.business;
  const isOwner = ctx.staff.role === "owner";
  const configured = openAIConfig() !== null;
  const pilot = await pilotEnabled(id).then((enabled) => ({ enabled, error: false })).catch(() => ({ enabled: false, error: true }));
  const tasks = (Object.keys(AI_TASKS) as AiTask[]).filter((task) => canUseTask(ctx.can, ctx.has, task));
  const canCheckOpenings = ctx.has("online_booking") && tasks.includes("service");
  const active = pilot.enabled && configured;
  const [daily, menu, activity] = await Promise.all([
    active && tasks.includes("daily") ? loadDailyEvidence(ctx).catch(() => null) : null,
    active && (tasks.includes("service") || tasks.includes("campaign")) ? loadPublicServices(id).catch(() => null) : [],
    isOwner && !pilot.error ? draftActivity(ctx).catch(() => null) : [],
  ]);
  const services = (menu ?? []).filter((s) => !s.is_add_on).map(({ id, name }) => ({ id, name }));
  const today = todayIn(timezone);
  const reports = daily ? `/app/reports?range=custom&from=${daily.from}&to=${daily.to}` : "/app/reports";
  const insights = daily ? `/app/reports/clients?range=custom&from=${daily.from}&to=${daily.to}` : "/app/reports/clients";
  const draftTasks = tasks.filter((task) => task !== "daily" || daily);
  return (
    <StaffShell current="/app/ai">
      <main className="mx-auto max-w-5xl space-y-4 px-4 py-4">
        <StaffPageHeader title="AI tools" description={`Staff assistance for ${ctx.business.name}`} actions={isOwner &&
          <PilotControl key={`${id}:${pilot.enabled}`} businessId={id} enabled={pilot.enabled} disabled={pilot.error || !configured && !pilot.enabled} />
        } />
        {pilot.error && <p role="alert" className="staff-error">AI settings are unavailable. The assistant is paused.</p>}
        {!pilot.error && !configured && <p className={panel}>{isOwner ? "Configure the OpenAI API key on the server to start this pilot." : "AI drafting is unavailable at this location."}</p>}
        {!pilot.error && configured && !pilot.enabled && <p className={panel}>{isOwner ? "Enable AI for this location to let authorized staff generate drafts using OpenAI. Only approved salon facts and aggregate report data are sent." : "Ask the salon owner to enable AI at this location."}</p>}
        {active && (
          <>
            <p className="text-sm text-muted">OpenAI drafts use salon facts and aggregate data. Review each draft before sharing. Use Front desk for client-specific questions and decisions.</p>
            {tasks.includes("daily") && (daily ? (
              <section className={panel} aria-labelledby="daily-actions">
                <h2 id="daily-actions" className="text-lg font-bold">Daily actions</h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  {daily.checkoutCount !== null && <div className="space-y-2 rounded-xl border border-line p-3">
                    <h3 className="font-semibold">Review unfinished visits</h3>
                    <p className="text-sm">{daily.checkoutCount} past scheduled end and still checked in or in service since {daily.checkoutFrom}.</p>
                    <ul className="space-y-1 text-sm">
                      {daily.checkoutLinks.map((visit) => <li key={visit.id}><Link className="underline" href={`/app/calendar?view=day&date=${visit.date}&appointment=${visit.id}`}>{visit.date} · {visit.status}</Link></li>)}
                    </ul>
                    <Link href="/app/front-desk" className="staff-control">Open Front desk</Link>
                  </div>}
                  <div className="space-y-2 rounded-xl border border-line p-3">
                    <h3 className="font-semibold">Review rebooking and service sales</h3>
                    <p className="text-sm">{daily.rebookedVisits} rebooked visits out of {daily.completedVisits} completed · {money(daily.serviceSalesCents)} in service sales.</p>
                    <p className="text-sm text-muted">{daily.from} to {daily.to}. Direct costs are unavailable in this report.</p>
                    <Link href={reports} className="staff-control">Open report</Link>
                  </div>
                  {daily.retention && <div className="space-y-2 rounded-xl border border-line p-3">
                    <h3 className="font-semibold">Review client follow-up</h3>
                    <p className="text-sm">{daily.retention.first} first-time guests in the report period and {daily.retention.lapsed} lapsed guests have no next booking and are opted in to texts.</p>
                    <p className="text-sm text-muted">Review consent and the next booking again before contacting a client.</p>
                    <Link href={insights} className="staff-control">Open client insights</Link>
                  </div>}
                  {daily.stock && <div className="space-y-2 rounded-xl border border-line p-3">
                    <h3 className="font-semibold">Check current stock</h3>
                    <p className="text-sm">{daily.stock.low} low · {daily.stock.out} out, based on the latest recorded counts.</p>
                    <Link href="/app/inventory" className="staff-control">Open Inventory</Link>
                  </div>}
                </div>
                <p className="text-xs text-muted">Checked <When at={daily.observedAt} tz={timezone} as="datetime" /> · Salon days in {zoneLabel(timezone)}</p>
              </section>
            ) : <p role="alert" className="staff-error">Daily actions couldn’t load. Check the source in <Link href={reports} className="underline">Reports</Link>.</p>)}
            {menu === null && <p role="alert" className="staff-error">The online service menu couldn’t load.</p>}
            <div className="grid items-start gap-4 lg:grid-cols-2">
              {draftTasks.length ? <DraftForm key={id} businessId={id} tasks={draftTasks} services={services} /> : <p className={panel}>Ask the owner for access to the staff tools you need to draft from.</p>}
              {canCheckOpenings && <OpeningForm key={id} businessId={id} today={today} maxDate={addDays(today, 14)} services={services} />}
            </div>
          </>
        )}
        {isOwner && !pilot.error && (
          <section className={panel} aria-labelledby="ai-activity">
            <h2 id="ai-activity" className="text-lg font-bold">Draft activity</h2>
            {activity === null ? <p role="alert" className="staff-error">Draft activity couldn’t load.</p> : activity.length ? (
              <ul className="divide-y divide-line text-sm">
                {activity.map((run) => isAiTask(run.task) && <li key={run.id} className="flex flex-wrap justify-between gap-2 py-2">
                  <span>{AI_TASKS[run.task].label}</span>
                  <span className="text-muted"><When at={run.created_at} tz={timezone} as="datetime" /> · {outcomes[run.outcome as keyof typeof outcomes]}{run.review ? ` · ${run.review}` : ""}</span>
                </li>)}
              </ul>
            ) : <p className="text-sm text-muted">No drafts requested yet.</p>}
          </section>
        )}
      </main>
    </StaffShell>
  );
}
