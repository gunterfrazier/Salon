export async function verifyStripeSignature(body: string, header: string | null, secret: string, now = Date.now()) {
  const fields = (header ?? "").split(",").map((p) => p.trim().split("=", 2));
  const timestamp = fields.find(([key]) => key === "t")?.[1] ?? "";
  if (!/^\d{1,12}$/.test(timestamp) || Math.abs(now - Number(timestamp) * 1000) > 300_000) return false;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const input = encoder.encode(`${timestamp}.${body}`);
  for (const [version, signature] of fields) {
    if (version !== "v1" || !/^[a-f0-9]{64}$/.test(signature ?? "")) continue;
    const bytes = Uint8Array.from(signature.match(/../g)!, (pair) => parseInt(pair, 16));
    if (await crypto.subtle.verify("HMAC", key, bytes, input)) return true;
  }
  return false;
}
