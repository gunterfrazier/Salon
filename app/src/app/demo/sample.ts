import policyJson from "../../../seed/policies.json";
import rulesJson from "../../../seed/pricing-rules.json";
import type { PublicService } from "@/lib/data/public-booking";
import type { PolicySettings } from "@/lib/policy/types";
import type { BundleRule } from "@/lib/pricing/discounts";
import type { Hours } from "@/lib/booking/availability";

export const sampleSalon = {
  name: "Juniper & Ash Salon",
  timezone: "America/Chicago",
  hours: { tue: ["09:00", "17:00"], wed: ["09:00", "17:00"], thu: ["09:00", "17:00"] } satisfies Hours,
  policy: policyJson as PolicySettings,
  rules: rulesJson.bundles as BundleRule[],
};

export const sampleDates = ["2026-12-01", "2026-12-02", "2026-12-03"];
export const sampleTimes = ["09:00", "10:30", "13:00"];
export const sampleServices: PublicService[] = [
  {
    id: "color", key: "all_over_color", name: "All Over Color", description: "A single-process color from roots to ends.",
    price_type: "starting_at", price_cents: 9000, estimated_hours: null, active_min: 40, processing_min: 30, finish_min: 10,
    deposit_category: "color", stage: "chemical", includes: [], is_add_on: false, category: "Color", sort: 0, categorySort: 0,
  },
  {
    id: "style", key: "style", name: "Style", description: "Blow-dry and finished style.",
    price_type: "fixed", price_cents: 3000, estimated_hours: null, active_min: 45, processing_min: 0, finish_min: 0,
    deposit_category: "standard", stage: "style", includes: [], is_add_on: false, category: "Styling", sort: 0, categorySort: 1,
  },
];
