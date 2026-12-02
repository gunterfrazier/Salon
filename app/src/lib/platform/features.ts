/**
 * Connected-commerce features are switched on separately, so one unfinished
 * agreement never blocks the rest of the platform.
 *  - Shopify: needs the app's keys (SHOPIFY_API_KEY, SHOPIFY_API_SECRET) and a
 *    token encryption key (SHOPIFY_TOKEN_KEY, 32 bytes base64).
 *  - Supplier program: FEATURE_SUPPLIER_PROGRAM=1 for the platform, then turned on
 *    per salon, once contracts, tax and fee policy are approved.
 */
export function shopifyAvailable(env: Record<string, string | undefined> = process.env): boolean {
  return !!(env.SHOPIFY_API_KEY && env.SHOPIFY_API_SECRET && env.SHOPIFY_TOKEN_KEY);
}

export function supplierProgramAvailable(storeSettings: unknown, env: Record<string, string | undefined> = process.env): boolean {
  return env.FEATURE_SUPPLIER_PROGRAM === "1" && !!storeSettings && typeof storeSettings === "object" && (storeSettings as { supplierProgram?: unknown }).supplierProgram === true;
}
