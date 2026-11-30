import { addDays, isDateStr, parseHHMM, weekday, zonedToUtc } from "../time/zone";

export const staffingRoles = ["stylist", "front_desk"] as const;
export type StaffingRole = (typeof staffingRoles)[number];

export interface CoverageBlock {
  start: string;
  end: string;
  stylist: number;
  front_desk: number;
}

export interface StaffingTemplate extends CoverageBlock {
  weekdays: number[];
}

export interface StaffingRules {
  templates: StaffingTemplate[];
  dailyShiftLimit?: number;
  overrides: { date: string; closed: boolean; blocks: CoverageBlock[] }[];
}

export interface CoverageShift {
  staffId: string;
  role: StaffingRole;
  start: number;
  end: number;
}

export function validateStaffingRules(value: unknown): StaffingRules | null {
  if (!value || typeof value !== "object") return null;
  const { templates, overrides, dailyShiftLimit } = value as StaffingRules;
  const block = (raw: unknown): raw is CoverageBlock => {
    if (!raw || typeof raw !== "object") return false;
    const item = raw as CoverageBlock;
    if (![item.start, item.end].every((time) => typeof time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(time)) || item.start === item.end) return false;
    return staffingRoles.every((role) => Number.isInteger(item[role]) && item[role] >= 0 && item[role] <= 30);
  };
  if (!Array.isArray(templates) || templates.length > 100 || !templates.every((item) =>
    block(item) && Array.isArray(item.weekdays) && item.weekdays.length > 0 && item.weekdays.every((day) => Number.isInteger(day) && day >= 0 && day <= 6))) return null;
  if (!Array.isArray(overrides) || overrides.length > 100 || !overrides.every((item) =>
    item && isDateStr(item.date) && typeof item.closed === "boolean" && Array.isArray(item.blocks) && item.blocks.length <= 30 && item.blocks.every(block))) return null;
  if (new Set(overrides.map((item) => item.date)).size !== overrides.length) return null;
  if (dailyShiftLimit !== undefined && (!Number.isInteger(dailyShiftLimit) || dailyShiftLimit < 0 || dailyShiftLimit > 20)) return null;
  const strip = ({ start, end, stylist, front_desk }: CoverageBlock) => ({ start, end, stylist, front_desk });
  return {
    ...(dailyShiftLimit === undefined ? {} : { dailyShiftLimit }),
    templates: templates.map((item) => ({ ...strip(item), weekdays: [...new Set(item.weekdays)] })),
    overrides: overrides.map(({ date, closed, blocks }) => ({ date, closed, blocks: closed ? [] : blocks.map(strip) })),
  };
}

const empty = { templates: [], overrides: [] } satisfies StaffingRules;
export function staffingRules(raw: unknown): StaffingRules {
  return validateStaffingRules(raw) ?? empty;
}

export type CoverageState = "Closed" | "Unconfigured" | "Unstaffed" | "Understaffed" | "Fully staffed";

export function dayCoverage(date: string, timezone: string, rules: StaffingRules, closedByCalendar: boolean, shifts: CoverageShift[]) {
  const override = rules.overrides.find((item) => item.date === date);
  const closed = override?.closed ?? closedByCalendar;
  const required = override?.blocks ?? rules.templates.filter((item) => item.weekdays.includes(weekday(date)));
  const blocks = closed ? [] : required.map((block) => {
    const start = zonedToUtc(date, parseHHMM(block.start), timezone).getTime();
    const end = zonedToUtc(block.end > block.start ? date : addDays(date, 1), parseHHMM(block.end), timezone).getTime();
    const overlaps = shifts.filter((shift) => shift.start < end && shift.end > start);
    const boundaries = new Set([start, ...overlaps.flatMap((shift) => [shift.start, shift.end]).filter((at) => start < at && at < end)]);
    const roles = staffingRoles.map((role) => {
      const matching = overlaps.filter((shift) => shift.role === role);
      const assigned = Math.min(...[...boundaries].map((time) => new Set(matching.filter((shift) => shift.start <= time && shift.end > time).map((shift) => shift.staffId)).size));
      return { role, required: block[role], assigned, gap: Math.max(0, block[role] - assigned) };
    });
    return {
      start: block.start, end: block.end, roles,
      requiredMinutes: Math.max(0, (end - start) / 60000) * (block.stylist + block.front_desk),
      hasStaff: roles.some((role) => role.required > 0 && overlaps.some((shift) => shift.role === role.role)),
    };
  });
  const gaps = blocks.reduce((sum, block) => sum + block.roles.reduce((n, role) => n + role.gap, 0), 0);
  const state: CoverageState = closed ? "Closed" : !blocks.length ? "Unconfigured" : !gaps ? "Fully staffed" : blocks.some((block) => block.hasStaff) ? "Understaffed" : "Unstaffed";
  return { date, state, gaps, blocks, requiredMinutes: blocks.reduce((sum, block) => sum + block.requiredMinutes, 0) };
}

/** Approved minutes replace elapsed scheduled work for planning purposes. */
export function projectedMinutes(approvedActualMinutes: number, remainingScheduledMinutes: number): number {
  return Math.max(0, approvedActualMinutes) + Math.max(0, remainingScheduledMinutes);
}
