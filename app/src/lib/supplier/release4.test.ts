import { describe, expect, it } from "vitest";
import { shopifyAvailable, supplierProgramAvailable } from "../platform/features";
import { installUrl, openToken, sealToken, validShop, verifyQueryHmac, verifyWebhookHmac } from "../shopify/auth";
import { cleanLinks } from "../store/links";
import { checkPrice, payoutStanding, salonShare, versionAt } from "./payout";

const v = { id: "v1", baseShareBp: 2000, aboveFloorBp: 10000 };

describe("supplier payouts", () => {
  it("matches the plan's worked example: $30 minimum, $36 price → $12", () => {
    expect(salonShare(3600, 3000, v)).toEqual({ base: 600, above: 600, total: 1200 });
    expect(salonShare(3000, 3000, v).total).toBe(600);
    expect(() => salonShare(2900, 3000, v)).toThrow(/minimum/);
  });
  it("checks listing prices against the floor", () => {
    expect(checkPrice(3600, 3000)).toBeNull();
    expect(checkPrice(2500, 3000)).toMatch(/\$30\.00/);
  });
  it("uses the version in force when the order was placed", () => {
    const list = [{ effectiveFrom: "2026-01-01T00:00:00Z", id: "a" }, { effectiveFrom: "2026-06-01T00:00:00Z", id: "b" }];
    expect(versionAt(list, new Date("2026-03-01"))?.id).toBe("a");
    expect(versionAt(list, new Date("2026-07-01"))?.id).toBe("b");
    expect(versionAt(list, new Date("2025-07-01"))).toBeNull();
  });
  it("nets reversals in the ledger", () => {
    expect(payoutStanding([{ status: "pending", amountCents: 1200 }, { status: "payable", amountCents: 0 }])).toEqual({ status: "payable", netCents: 1200 });
    expect(payoutStanding([{ status: "pending", amountCents: 1200 }, { status: "reversed", amountCents: -1200 }])).toEqual({ status: "reversed", netCents: 0 });
    expect(payoutStanding([])).toEqual({ status: null, netCents: 0 });
  });
});

describe("shopify connection", () => {
  it("accepts only myshopify domains", () => {
    expect(validShop("Intensity-Salon")).toBe("intensity-salon.myshopify.com");
    expect(validShop("https://intensity-salon.myshopify.com/admin")).toBe("intensity-salon.myshopify.com");
    expect(validShop("evil.com")).toBeNull();
    expect(validShop("a.b.myshopify.com")).toBeNull();
  });
  it("verifies redirect and webhook signatures", async () => {
    const secret = "hush";
    const params: Record<string, string> = { code: "abc", shop: "x.myshopify.com", state: "s1", timestamp: "1700000000" };
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const msg = "code=abc&shop=x.myshopify.com&state=s1&timestamp=1700000000";
    const sig = [...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(msg)))].map((x) => x.toString(16).padStart(2, "0")).join("");
    expect(await verifyQueryHmac({ ...params, hmac: sig }, secret)).toBe(true);
    expect(await verifyQueryHmac({ ...params, shop: "y.myshopify.com", hmac: sig }, secret)).toBe(false);
    expect(await verifyQueryHmac(params, secret)).toBe(false);
    const body = new TextEncoder().encode('{"id":1}');
    const wsig = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", key, body))));
    expect(await verifyWebhookHmac(body, wsig, secret)).toBe(true);
    expect(await verifyWebhookHmac(new TextEncoder().encode('{"id":2}'), wsig, secret)).toBe(false);
    expect(await verifyWebhookHmac(body, null, secret)).toBe(false);
  });
  it("seals tokens so only the key opens them", async () => {
    const k = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
    const other = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
    const sealed = await sealToken("shpat_secret", k);
    expect(sealed).not.toContain("shpat");
    expect(await openToken(sealed, k)).toBe("shpat_secret");
    await expect(openToken(sealed, other)).rejects.toThrow();
  });
  it("builds the install address", () => {
    expect(installUrl("x.myshopify.com", "key", "https://chairvana.app/api/shopify/callback", "st")).toBe("https://x.myshopify.com/admin/oauth/authorize?client_id=key&scope=read_products%2Cread_inventory%2Cread_locations%2Cread_orders&redirect_uri=https%3A%2F%2Fchairvana.app%2Fapi%2Fshopify%2Fcallback&state=st");
  });
});

describe("feature switches and links", () => {
  it("keeps connected commerce off until configured", () => {
    expect(shopifyAvailable({})).toBe(false);
    expect(shopifyAvailable({ SHOPIFY_API_KEY: "a", SHOPIFY_API_SECRET: "b", SHOPIFY_TOKEN_KEY: "c" })).toBe(true);
    expect(supplierProgramAvailable({ supplierProgram: true }, {})).toBe(false);
    expect(supplierProgramAvailable({ supplierProgram: true }, { FEATURE_SUPPLIER_PROGRAM: "1" })).toBe(true);
    expect(supplierProgramAvailable({}, { FEATURE_SUPPLIER_PROGRAM: "1" })).toBe(false);
  });
  it("keeps only labeled https links, up to three", () => {
    expect(cleanLinks([{ label: " Salon merch ", url: "https://shop.example.com/" }, { label: "Bad", url: "http://x.com" }, { label: "", url: "https://y.com" }, { label: "JS", url: "javascript:alert(1)" }]))
      .toEqual([{ key: "link-1", label: "Salon merch", url: "https://shop.example.com/" }]);
    expect(cleanLinks([1, 2, 3, 4].map((i) => ({ label: `L${i}`, url: `https://s${i}.com` }))).length).toBe(3);
  });
});
