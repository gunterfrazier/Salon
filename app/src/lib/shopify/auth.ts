/**
 * Connecting a salon's existing Shopify store: pure helpers for the OAuth
 * install, request and webhook signatures, and keeping the access token
 * encrypted at rest. Nothing here talks to Shopify.
 */

export const SHOPIFY_SCOPES = "read_products,read_inventory,read_locations,read_orders";

/** "intensity-salon.myshopify.com", lowercased; null for anything else. */
export function validShop(raw: unknown): string | null {
  const s = String(raw ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  const full = s.endsWith(".myshopify.com") ? s : `${s}.myshopify.com`;
  return /^[a-z0-9][a-z0-9-]{0,59}\.myshopify\.com$/.test(full) ? full : null;
}

const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const b64 = (b: ArrayBuffer | Uint8Array) => {
  let s = "";
  for (const x of new Uint8Array(b instanceof Uint8Array ? b : new Uint8Array(b))) s += String.fromCharCode(x);
  return btoa(s);
};
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function hmac(secret: string, data: string | Uint8Array): Promise<ArrayBuffer> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", key, typeof data === "string" ? enc.encode(data) : new Uint8Array(data));
}

/** Compare without leaking timing. */
function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** Shopify's signature on a redirect: hex HMAC-SHA256 of the other query params, sorted, as k=v joined by &. */
export async function verifyQueryHmac(params: Record<string, string>, secret: string): Promise<boolean> {
  const given = params.hmac;
  if (!given) return false;
  const msg = Object.keys(params).filter((k) => k !== "hmac" && k !== "signature").sort().map((k) => `${k}=${params[k]}`).join("&");
  return same(hex(await hmac(secret, msg)), given.toLowerCase());
}

/** Shopify's webhook signature: base64 HMAC-SHA256 of the raw body. */
export async function verifyWebhookHmac(rawBody: Uint8Array, header: string | null, secret: string): Promise<boolean> {
  if (!header) return false;
  return same(b64(await hmac(secret, rawBody)), header);
}

/** Where to send the owner to approve the app on their store. */
export function installUrl(shop: string, apiKey: string, redirectUri: string, state: string, scopes = SHOPIFY_SCOPES): string {
  const q = new URLSearchParams({ client_id: apiKey, scope: scopes, redirect_uri: redirectUri, state });
  return `https://${shop}/admin/oauth/authorize?${q}`;
}

async function aesKey(keyB64: string): Promise<CryptoKey> {
  const raw = unb64(keyB64);
  if (raw.length !== 32) throw new Error("SHOPIFY_TOKEN_KEY must be 32 bytes, base64");
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

/** Encrypt a token for storage: base64(iv + ciphertext). */
export async function sealToken(token: string, keyB64: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aesKey(keyB64), enc.encode(token)));
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv);
  out.set(ct, iv.length);
  return b64(out);
}

export async function openToken(sealed: string, keyB64: string): Promise<string> {
  const all = unb64(sealed);
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: all.slice(0, 12) }, await aesKey(keyB64), all.slice(12));
  return new TextDecoder().decode(pt);
}
