import "server-only";
import type { PublicBusiness, PublicService } from "../data/public-booking";
import { salonOpenings } from "../discovery/openings";
import { todayIn } from "../time/zone";
import { entryCriteria, type WaitEntry } from "./match";

export type WaitlistCriteria = Pick<WaitEntry, "staffId" | "serviceIds" | "weekdays" | "timeFrom" | "timeTo" | "dateFrom" | "dateTo">;

/** A request gets the full matching window, without the discovery UI's result limits. */
export async function waitlistAvailability(b: PublicBusiness, menu: PublicService[], entry: WaitlistCriteria, now: Date) {
  const services = entry.serviceIds.flatMap((id) => menu.find((s) => s.id === id) ?? []);
  if (!services.length || services.length !== entry.serviceIds.length || services.every((s) => s.is_add_on)) return { services, openings: [] };
  const openings = await salonOpenings(b, services, entryCriteria(entry, todayIn(b.timezone, now)), entry.staffId, {
    through: entry.dateTo, limit: Infinity, perDay: Infinity, now,
  });
  return { services, openings };
}
