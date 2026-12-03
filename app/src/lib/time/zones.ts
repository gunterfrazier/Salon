/** Time zones a salon can pick for its hours, and checks for zones a device reports. */

export function isTimeZone(z: unknown): z is string {
  if (typeof z !== "string" || !z || z.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: z });
    return true;
  } catch {
    return false;
  }
}

/** A zone from a device or a form, or null when it isn't a real zone. */
export const cleanZone = (z: unknown): string | null => (isTimeZone(z) ? z : null);

/** The usual US zones first; any other zone can still be chosen from the full list. */
export const COMMON_ZONES: { zone: string; label: string }[] = [
  { zone: "America/New_York", label: "Eastern Time" },
  { zone: "America/Chicago", label: "Central Time" },
  { zone: "America/Denver", label: "Mountain Time" },
  { zone: "America/Phoenix", label: "Mountain Time, Arizona (no daylight saving)" },
  { zone: "America/Los_Angeles", label: "Pacific Time" },
  { zone: "America/Anchorage", label: "Alaska Time" },
  { zone: "Pacific/Honolulu", label: "Hawaii Time" },
  { zone: "America/Puerto_Rico", label: "Atlantic Time, Puerto Rico" },
];

/** Every zone this device knows, for the "other zone" list. */
export function allZones(): string[] {
  try {
    const list = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone");
    if (list?.length) return list;
  } catch {
    /* older engines */
  }
  return COMMON_ZONES.map((z) => z.zone);
}
