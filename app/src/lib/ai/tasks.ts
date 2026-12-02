import type { Permission } from "../auth/permissions";

export const AI_TASKS = {
  hours: { label: "Salon hours reply", permissions: ["booking.manage"] },
  service: { label: "Service and pricing reply", permissions: ["booking.manage"] },
  policy: { label: "Booking policy reply", permissions: ["booking.manage"] },
  campaign: { label: "Service announcement", permissions: ["settings.salon"] },
  daily: { label: "Summarize daily actions", permissions: ["calendar.all", "reports.view"] },
} as const satisfies Record<string, { label: string; permissions: readonly Permission[] }>;

export type AiTask = keyof typeof AI_TASKS;
export type Draft = { text: string; needsStaff: boolean; reason: string };
export type Review = "reviewed" | "dismissed";
export type GenerateResult =
  | { ok: true; draft: Draft; runId: string }
  | { ok: false; error: string };

export function isAiTask(value: unknown): value is AiTask {
  return typeof value === "string" && Object.hasOwn(AI_TASKS, value);
}

export function canUseTask(can: (permission: Permission) => boolean, task: AiTask) {
  return can("ai.use") && AI_TASKS[task].permissions.every(can);
}

export const requiresService = (task: AiTask) => task === "service" || task === "campaign";
