"use server";

import { revalidatePath } from "next/cache";
import { getTimes } from "@/app/book/actions";
import { loadDailyEvidence, dailyFacts } from "@/lib/ai/evidence";
import { openAIConfig, generateOpenAIDraft } from "@/lib/ai/openai";
import { pilotEnabled } from "@/lib/ai/pilot";
import { canUseTask, isAiTask, requiresService, type GenerateResult, type Review } from "@/lib/ai/tasks";
import { getContext } from "@/lib/context";
import { loadPublicBusiness, loadPublicServices } from "@/lib/data/public-booking";
import { money } from "@/lib/format";
import { policyText } from "@/lib/policy/text";
import { createAdminClient } from "@/lib/supabase/admin";
import { addDays, formatSlot, isDateStr, parseHHMM, todayIn } from "@/lib/time/zone";
import { cleanWalkinSettings } from "@/lib/walkins/engine";
import { lineBusinessBySlug } from "@/lib/walkins/server";

const denied = { ok: false, error: "You can’t use this AI tool at the active location." } as const;
const unavailable = { ok: false, error: "The assistant is temporarily unavailable. You can continue in the regular staff tools." } as const;

export async function setAiPilot(businessId: string, enabled: boolean) {
  const ctx = await getContext();
  if (ctx.business.id !== businessId || ctx.staff.role !== "owner") return denied;
  if (typeof enabled !== "boolean") return denied;
  if (enabled && !openAIConfig()) return { ok: false, error: "The server needs an OpenAI API key before you can enable AI." } as const;
  const { error } = await createAdminClient().from("ai_pilot_settings").upsert({
    business_id: ctx.business.id, enabled, changed_by: ctx.staff.id, changed_at: new Date().toISOString(),
  });
  if (error) return unavailable;
  revalidatePath("/app/ai");
  return { ok: true } as const;
}

export async function generateAiDraft(businessId: string, task: string, serviceId: string): Promise<GenerateResult> {
  const ctx = await getContext();
  if (ctx.business.id !== businessId || !isAiTask(task) || !canUseTask(ctx.can, ctx.has, task)) return denied;
  const config = openAIConfig();
  if (!config) return unavailable;

  try {
    if (!await pilotEnabled(ctx.business.id)) return denied;
    let facts: Record<string, unknown>;
    const date = todayIn(ctx.business.timezone);
    if (requiresService(task)) {
      const service = (await loadPublicServices(ctx.business.id)).find((row) => row.id === serviceId && !row.is_add_on);
      if (!service) return { ok: false, error: "Choose a service from this location’s online menu." };
      const price = money(service.price_cents);
      facts = {
        service: service.name.slice(0, 100),
        date,
        listedDurationMinutes: service.active_min + service.processing_min + service.finish_min,
        listedPrice: service.price_type === "starting_at" ? `From ${price}` : service.price_type === "hourly" ? `${price} per hour` : price,
        pricingNote: "Menu price and duration. Provider-specific rates, processing times and packages can change the final quote.",
        purpose: task === "campaign" ? "Write a short service announcement for staff to review. There is no promotion." : "Draft a reply describing this service’s listed price and duration.",
      };
    } else if (task === "daily") {
      facts = dailyFacts(await loadDailyEvidence(ctx));
    } else if (task === "hours") {
      facts = { weeklyHours: ctx.business.business_hours, timezone: ctx.business.timezone, date, purpose: "Draft a reply about regular weekly hours. Ask staff to check date-specific closures." };
    } else {
      facts = { standardBookingPolicy: policyText(ctx.business.policy_settings), purpose: "Draft a reply explaining standard booking, cancellation and deposit policies. Staff should check any individual exceptions." };
    }

    const db = createAdminClient();
    const { data: runId, error: reserveError } = await db.rpc("reserve_ai_draft", {
      p_business: ctx.business.id, p_staff: ctx.staff.id, p_task: task, p_model: config.model, p_source_date: date,
    });
    if (reserveError) return unavailable;
    if (!runId) return { ok: false, error: "This location’s draft limit has been reached or AI was turned off. Try again later." };

    const result = await generateOpenAIDraft(config, task, facts);
    const { error: auditError } = await db.from("ai_draft_runs").update({
      outcome: result.ok ? result.draft.needsStaff ? "handoff" : "ready" : "unavailable",
      provider_request_id: result.requestId,
    }).eq("business_id", ctx.business.id).eq("id", runId);
    if (auditError || !result.ok || !await pilotEnabled(ctx.business.id)) return unavailable;
    revalidatePath("/app/ai");
    return { ok: true, draft: result.draft, runId: runId as string };
  } catch {
    return unavailable;
  }
}

export async function reviewAiDraft(businessId: string, runId: string, review: Review) {
  const ctx = await getContext();
  if (ctx.business.id !== businessId || !ctx.can("ai.use") || !["reviewed", "dismissed"].includes(review)) return denied;
  const db = createAdminClient();
  const scope = { business_id: ctx.business.id, staff_id: ctx.staff.id, id: runId };
  const { data: run, error } = await db.from("ai_draft_runs").select("task")
    .match(scope).in("outcome", ["ready", "handoff"]).maybeSingle();
  if (error) return unavailable;
  if (!run || !isAiTask(run.task) || !canUseTask(ctx.can, ctx.has, run.task)) return denied;
  const { data, error: updateError } = await db.from("ai_draft_runs")
    .update({ review }).match(scope).is("review", null).select("id").maybeSingle();
  if (updateError || !data) return { ok: false, error: "This draft’s review couldn’t be saved or was already recorded." } as const;
  revalidatePath("/app/ai");
  return { ok: true } as const;
}

export async function checkAiOpenings(businessId: string, date: string, serviceId: string) {
  const ctx = await getContext();
  if (ctx.business.id !== businessId || !canUseTask(ctx.can, ctx.has, "service") || !ctx.has("online_booking")) return denied;
  const today = todayIn(ctx.business.timezone);
  if (!isDateStr(date) || date < today || date > addDays(today, 14) || addDays(date, 0) !== date) {
    return { ok: false, error: "Choose a date in the next 14 days." } as const;
  }

  try {
    if (!await pilotEnabled(ctx.business.id)) return denied;
    const salon = await loadPublicBusiness({ id: ctx.business.id });
    if (!salon) return { ok: false, error: "Online booking is unavailable at this location. Open Calendar to check manually." } as const;
    const line = await lineBusinessBySlug(createAdminClient(), salon.slug);
    if (line && cleanWalkinSettings(line.walkin_settings).mode === "only") {
      return { ok: false, error: "This location currently takes walk-ins only." } as const;
    }
    const service = (await loadPublicServices(salon.id)).find((s) => s.id === serviceId && !s.is_add_on);
    if (!service) return { ok: false, error: "Choose a service from this location’s online menu." } as const;

    const result = await getTimes(salon.slug, date, [service.id]);
    if (!result.ok) return result;
    return {
      ok: true,
      times: result.times.slice(0, 12).map((time) => formatSlot(date, parseHHMM(time), salon.timezone)),
      more: result.times.length > 12,
      href: `/s/${salon.slug}/book?services=${service.id}`,
    } as const;
  } catch {
    return { ok: false, error: "Couldn’t check live openings. Try Calendar." } as const;
  }
}
