import { describe, expect, it } from "vitest";
import { projectServiceStock, type ForecastVisit } from "./forecast";

const appointment = (id: string, start: string, overrides: Partial<ForecastVisit> = {}): ForecastVisit =>
  ({ id, start, clientId: "client", staffId: "stylist", chemicalServices: ["color", "gloss"], ...overrides });

describe("service stock forecast", () => {
  it("counts each visit, subtracts unexpired commitments supplied by the loader, and finds the earliest shortage", () => {
    const first = appointment("first", "2026-12-02");
    const second = appointment("second", "2026-12-04", { chemicalServices: ["gloss", "color"] });
    const prior = appointment("prior", "2026-11-01");
    const result = projectServiceStock([second, first], [prior], [
      { appointmentId: prior.id, productId: "tube", containers: 0.75 },
      { appointmentId: prior.id, productId: "tube", containers: 0.5 },
    ], [{ id: "tube", onHand: 3, reserved: 1, minQty: 0.5 }]);
    expect(result.covered).toBe(2);
    expect(result.incomplete).toEqual([]);
    expect(result.products).toEqual([{ id: "tube", onHand: 3, reserved: 1, minQty: 0.5, demand: 2.5, visits: 2, projected: -0.5, firstShortage: second.start, atReorder: true }]);
  });

  it("requires exact client, stylist and chemical services with actual stock history on the latest comparable visit", () => {
    const next = appointment("next", "2026-12-02");
    const prior = appointment("prior", "2026-11-01");
    const latest = appointment("latest", "2026-11-20");
    const other = appointment("other", "2026-11-29", { staffId: "other-stylist" });
    const stock = [{ id: "tube", onHand: 4, reserved: 0, minQty: null }];
    const usage = [{ appointmentId: prior.id, productId: "tube", containers: 2 }, { appointmentId: other.id, productId: "tube", containers: 9 }];
    expect(projectServiceStock([next], [prior, latest, other], usage, stock)).toMatchObject({ products: [], incomplete: [next], covered: 0 });
    expect(projectServiceStock([next], [prior, other], usage, stock).products[0]?.demand).toBe(2);
  });

  it("shows incomplete history for missing products and uses precise container units", () => {
    const next = appointment("next", "2026-12-02");
    const prior = appointment("prior", "2026-11-01");
    const result = projectServiceStock([next], [prior], [
      { appointmentId: prior.id, productId: "tracked", containers: 0.11 },
      { appointmentId: prior.id, productId: "tracked", containers: 0.22 },
      { appointmentId: prior.id, productId: "missing", containers: 0.1 },
    ], [{ id: "tracked", onHand: 0.33, reserved: 0, minQty: 0 }]);
    expect(result.incomplete).toEqual([next]);
    expect(result.products[0]).toMatchObject({ projected: 0, firstShortage: null, atReorder: true });
  });
});
