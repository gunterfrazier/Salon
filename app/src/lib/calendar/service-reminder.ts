export const REMINDER_ACTIONS = {
  check: { label: "Check client", done: "Mark checked" },
  rinse: { label: "Rinse", done: "Mark rinsed" },
} as const;

export type ReminderAction = keyof typeof REMINDER_ACTIONS;
export type ServiceReminder = { deadline: number; action: ReminderAction };

export const MAX_REMINDER_MINUTES = 180;

function validDeadline(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

export function readReminder(saved: string | null): ServiceReminder | null {
  if (!saved) return null;
  try {
    const value: unknown = JSON.parse(saved);
    // The original processing timer saved only a numeric deadline.
    if (validDeadline(value)) return { deadline: value, action: "check" };
    if (value && typeof value === "object" && "deadline" in value && "action" in value &&
      validDeadline(value.deadline) && (value.action === "check" || value.action === "rinse")) {
      return { deadline: value.deadline, action: value.action };
    }
  } catch {
    // Ignore unreadable storage and let the stylist set a fresh reminder.
  }
  return null;
}

export function reminderMinutes(value: string): number | null {
  if (!/^\d+$/.test(value)) return null;
  const minutes = Number(value);
  return minutes >= 1 && minutes <= MAX_REMINDER_MINUTES ? minutes : null;
}

export function secondsUntil(deadline: number, now: number): number {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}
