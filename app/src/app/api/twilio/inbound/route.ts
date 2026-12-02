import { NextResponse, type NextRequest } from "next/server";
import { replyKeyword, sameSignature, twilioSignature } from "@/lib/notify/inbound";
import { recordInboundText } from "@/lib/inbox/server";
import { setTextingFor } from "@/lib/notify/optout";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/** Empty reply: Twilio answers STOP and HELP itself (its opt-out settings), so we add nothing. */
const twiml = () => new NextResponse('<?xml version="1.0" encoding="UTF-8"?><Response></Response>', { headers: { "content-type": "text/xml" } });

/**
 * Twilio calls this when a client texts the salon number. Only requests signed
 * with this account's auth token are accepted. STOP turns off "OK to text" for
 * that number everywhere; START turns it back on where it was on before. Any
 * other text lands in the Inbox of the salon the client most likely means.
 */
export async function POST(request: NextRequest) {
  const token = (process.env.TWILIO_AUTH_TOKEN ?? "").trim();
  if (!token) return NextResponse.json({ ok: false }, { status: 404 });
  const form = await request.formData().catch(() => null);
  if (!form) return NextResponse.json({ ok: false }, { status: 400 });
  const params: Record<string, string> = {};
  for (const [k, v] of form.entries()) if (typeof v === "string") params[k] = v;
  // Twilio signs the public address it called (the site URL, not the internal one).
  const site = (process.env.SITE_URL ?? "https://chairvana.app").replace(/\/$/, "");
  const expected = await twilioSignature(token, `${site}/api/twilio/inbound`, params);
  if (!sameSignature(request.headers.get("x-twilio-signature") ?? "", expected)) return NextResponse.json({ ok: false }, { status: 403 });

  const kw = replyKeyword(params.Body ?? "", params.OptOutType);
  if ((kw === "stop" || kw === "start") && params.From) {
    const r = await setTextingFor(createAdminClient(), params.From, kw === "start");
    console.log(`[sms] ${kw} from …${params.From.slice(-4)}: ${r.changed} record(s) updated`);
  } else if (!kw && params.From && params.Body) {
    // Anything else is a conversation: it goes to the salon's Inbox.
    const r = await recordInboundText(createAdminClient(), { from: params.From, body: params.Body, providerId: params.MessageSid ?? null }).catch((e) => {
      console.error(`[sms] inbound from …${params.From.slice(-4)} not saved: ${e}`);
      return null;
    });
    if (!r) console.log(`[sms] inbound from …${params.From.slice(-4)}: no matching client`);
  }
  return twiml();
}
