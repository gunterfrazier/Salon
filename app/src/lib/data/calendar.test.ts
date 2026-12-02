import { expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { loadCalendar } from "./calendar";

type Context = Parameters<typeof loadCalendar>[0];

function calendarContext(bookable: boolean, teamAccess: boolean, secondStylist = true) {
  const staff = [
    { id: "me", role: "stylist", active: true, bookable, sort: 0 },
    { id: "other", role: "stylist", active: true, bookable: secondStylist, sort: 1 },
  ];
  const appointmentsFor = vi.fn();
  const supabase = {
    from(table: string) {
      const query = {
        select: () => query,
        eq: () => query,
        lt: () => query,
        gt: () => query,
        not: () => query,
        order: () => query,
        limit: () => query,
        in: (_column: string, values: string[]) => {
          if (table === "appointments") appointmentsFor(values);
          return query;
        },
        then: (resolve: (result: { data: typeof staff; error: null }) => void) => {
          resolve({ data: table === "staff" ? staff : [], error: null });
        },
      };
      return query;
    },
  };
  const context = {
    supabase,
    business: { id: "salon", timezone: "UTC", pricing_rules: {} },
    staff: staff[0],
    can: (permission: string) => permission === "clients.view_all" || (permission === "calendar.all" && teamAccess),
  } as unknown as Context;
  return { context, appointmentsFor };
}

it.each([
  { scenario: "bookable stylist", bookable: true, teamAccess: true, staff: undefined, viewStaff: "me" },
  { scenario: "only bookable stylist", bookable: true, teamAccess: true, secondStylist: false, staff: undefined, viewStaff: "me" },
  { scenario: "Everyone selected", bookable: true, teamAccess: true, staff: null, viewStaff: null },
  { scenario: "another stylist selected", bookable: true, teamAccess: true, staff: "other", viewStaff: "other" },
  { scenario: "non-bookable staff", bookable: false, teamAccess: true, staff: undefined, viewStaff: null },
  { scenario: "no team access", bookable: true, teamAccess: false, staff: null, viewStaff: "me" },
])("loads the expected appointments for $scenario", async ({ bookable, teamAccess, secondStylist, staff, viewStaff }) => {
  const { context, appointmentsFor } = calendarContext(bookable, teamAccess, secondStylist);
  const data = await loadCalendar(context, { from: "2026-12-01", view: "day", staff, preferOwn: true });
  expect(data.viewStaff).toBe(viewStaff);
  expect(appointmentsFor).toHaveBeenCalledWith(viewStaff ? [viewStaff] : ["me", "other"]);
});
