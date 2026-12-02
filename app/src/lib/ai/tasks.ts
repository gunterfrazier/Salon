import type { Permission } from "../auth/permissions";
import type { Feature } from "../features/catalog";

export const AI_TASKS = {
  hours: { label: "Salon hours reply", permissions: ["booking.manage"], feature: null },
  service: { label: "Service and pricing reply", permissions: ["booking.manage"], feature: null },
  policy: { label: "Booking policy reply", permissions: ["booking.manage"], feature: null },
  campaign: { label: "Service announcement", permissions: ["settings.salon"], feature: "marketing" },
  daily: { label: "Summarize daily actions", permissions: ["calendar.all", "reports.view"], feature: "reports" },
} as const satisfies Record<string, { label: string; permissions: readonly Permission[]; feature: Feature | null }>;

export type AiTask = keyof typeof AI_TASKS;
export type Draft = { text: string; needsStaff: boolean; reason: string };
export type Review = "reviewed" | "dismissed";
export type GenerateResult =
  | { ok: true; draft: Draft; runId: string }
  | { ok: false; error: string };

export function isAiTask(value: unknown): value is AiTask {
  return typeof value === "string" && Object.hasOwn(AI_TASKS, value);
}

export function canUseTask(can: (permission: Permission) => boolean, has: (feature: Feature) => boolean, task: AiTask) {
  const { permissions, feature } = AI_TASKS[task];
  return can("ai.use") && permissions.every(can) && (!feature || has(feature));
}

export const requiresService = (task: AiTask) => task === "service" || task === "campaign";
