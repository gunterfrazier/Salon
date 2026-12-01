import { describe, expect, it } from "vitest";
import { cleanBuyer, cleanCart, orderError, stockLabel } from "./rules";

describe("store rules", () => {
  it("shows exact counts only when low", () => {
    expect(stockLabel(0)).toEqual({ label: "Out of stock", canBuy: false });
    expect(stockLabel(0.5)).toEqual({ label: "Out of stock", canBuy: false });
    expect(stockLabel(2)).toEqual({ label: "Only 2 left", canBuy: true });
    expect(stockLabel(12)).toEqual({ label: "In stock", canBuy: true });
  });
  it("cleans a cart", () => {
    const known = new Set(["a", "b"]);
    expect(cleanCart([{ productId: "a", qty: 1 }, { productId: "a", qty: 2 }, { productId: "b", qty: 1 }], known)).toEqual({ ok: true, items: [{ product_id: "a", qty: 3 }, { product_id: "b", qty: 1 }] });
    expect(cleanCart([], known).ok).toBe(false);
    expect(cleanCart([{ productId: "z", qty: 1 }], known).ok).toBe(false);
    expect(cleanCart([{ productId: "a", qty: 1.5 }], known).ok).toBe(false);
    expect(cleanCart([{ productId: "a", qty: 15 }, { productId: "a", qty: 10 }], known).ok).toBe(false);
  });
  it("needs a name and a way to reach the buyer", () => {
    expect(cleanBuyer({ name: " Ana  Lee ", phone: "(256) 555-0100" })).toEqual({ ok: true, value: { name: "Ana Lee", phone: "(256) 555-0100", email: null } });
    expect(cleanBuyer({ name: "Ana", email: "ANA@X.CO" })).toEqual({ ok: true, value: { name: "Ana", phone: null, email: "ana@x.co" } });
    expect(cleanBuyer({ name: "Ana" }).ok).toBe(false);
    expect(cleanBuyer({ name: "", phone: "2565550100" }).ok).toBe(false);
    expect(cleanBuyer({ name: "Ana", phone: "555" }).ok).toBe(false);
  });
  it("explains stock errors", () => {
    expect(orderError("Only 1 left of Shine Serum")).toBe("Only 1 of Shine Serum left. Lower the quantity to continue.");
    expect(orderError("Only 0 left of Shine Serum")).toBe("Shine Serum just sold out. Take it out of your bag to continue.");
    expect(orderError("boom")).toMatch(/couldn't place/);
  });
});
