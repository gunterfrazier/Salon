import { describe, expect, it } from "vitest";
import { permissionsFor } from "../auth/permissions";
import { ALL_FEATURES, featureForPath, featuresForProfile, isLegacy, PROFILES, resolveFeatures, trimPermissions, withRequirements } from "./catalog";
import { canOpenBooking, outstanding, requirementsFor } from "./readiness";
import { withoutDeposits } from "./effects";
import type { PolicySettings } from "../policy/types";

describe("features", () => {
  it("leaves salons that never chose with everything on", () => {
    expect(isLegacy(null, null)).toBe(true);
    expect([...resolveFeatures(null, null)].sort()).toEqual([...ALL_FEATURES].sort());
  });

  it("layers the organization's defaults, then the location's own choices", () => {
    const on = resolveFeatures({ inventory: false, kiosk: false }, { kiosk: true });
    expect(on.has("inventory")).toBe(false);
    expect(on.has("kiosk")).toBe(true);
    expect(on.has("calendar" as never)).toBe(false);
    expect(isLegacy({ inventory: false }, null)).toBe(false);
  });

  it("ignores unknown keys and non-boolean values", () => {
    const on = resolveFeatures(null, { nonsense: false, inventory: "no" });
    expect(on.has("inventory")).toBe(true);
  });

  it("turns off a feature whose requirement is off", () => {
    expect(resolveFeatures(null, { retail: false, storefront: true }).has("storefront")).toBe(false);
    expect([...withRequirements(["storefront"])].sort()).toEqual(["retail", "storefront"]);
  });

  it("maps pages to features by the longest path", () => {
    expect(featureForPath("/app/sell")).toBe("retail");
    expect(featureForPath("/app/sell/orders")).toBe("storefront");
    expect(featureForPath("/app/inventory/labels")).toBe("inventory");
    expect(featureForPath("/app/calendar")).toBeNull();
    expect(featureForPath("/app/selling")).toBeNull();
  });

  it("takes a turned-off feature's permissions from the team, not the owner", () => {
    const off = resolveFeatures(null, { retail: false, inventory: false });
    const stylist = trimPermissions(permissionsFor("stylist", {}), off, "stylist");
    expect(stylist.has("sell")).toBe(false);
    expect(stylist.has("inventory.view")).toBe(false);
    expect(stylist.has("booking.manage")).toBe(true);
    expect(trimPermissions(permissionsFor("owner", {}), off, "owner").has("sell")).toBe(true);
  });

  it("starts each kind of salon with its suggested workspace", () => {
    const solo = featuresForProfile("solo");
    expect(solo.online_booking).toBe(true);
    expect(solo.team).toBe(false);
    expect(solo.inventory).toBe(false);
    const team = featuresForProfile("team");
    expect(team.team && team.front_desk).toBe(true);
    expect(featuresForProfile("multi").locations).toBe(true);
    for (const p of Object.values(PROFILES)) for (const k of [...p.on, ...p.suggested]) expect(ALL_FEATURES).toContain(k);
  });
});

describe("readiness", () => {
  const empty = { bookableServices: 0, providers: 0, hasHours: false, depositMethods: 0 };
  const ready = { bookableServices: 2, providers: 1, hasHours: true, depositMethods: 1 };

  it("needs a service, a provider and hours before booking opens", () => {
    expect(requirementsFor("online_booking", empty).map((r) => r.key)).toEqual(["service", "provider", "hours"]);
    expect(canOpenBooking(new Set(["online_booking"]), empty)).toBe(false);
    expect(canOpenBooking(new Set(["online_booking"]), ready)).toBe(true);
    expect(canOpenBooking(new Set(), ready)).toBe(false);
  });

  it("skips appointment requirements for walk-in-only salons", () => {
    expect(requirementsFor("online_booking", { ...empty, walkinsOnly: true })).toEqual([]);
  });

  it("lists what the features that are on still need", () => {
    expect(outstanding(["deposits", "inventory"], empty).map((r) => `${r.feature}:${r.key}`)).toEqual(["deposits:payment"]);
  });

  it("asks for no deposit when deposits are off", () => {
    const policy = { deposits: { newClient: { enabledFor: { color: true, standard: true }, defaultAmount: { color: 50, standard: 0 }, minimumAmount: { color: 25, standard: 0 }, allowFullPrice: true }, flaggedClient: { enabled: true, appliesTo: "all_services", amount: "full" }, appliedToFinalBill: true, refundIfCancelledOutsideWindow: true } } as unknown as PolicySettings;
    const off = withoutDeposits(policy);
    expect(off.deposits.newClient.enabledFor).toEqual({ color: false, standard: false });
    expect(off.deposits.flaggedClient.enabled).toBe(false);
    expect(policy.deposits.newClient.enabledFor.color).toBe(true);
  });
});
