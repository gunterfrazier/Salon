import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { hqHost } from "@/lib/hq/roles";
import { shortSlug } from "@/lib/short-links";
import { supabasePublicKeyOrNull, supabaseUrlOrNull } from "@/lib/supabase/env";

/** Pages anyone can open without signing in. */
const PUBLIC = [/^\/api\/stripe\/(store|supply)$/, /^\/app\/login(\/|$)/, /^\/auth\//, /^\/api\/health$/, /^\/api\/cron\//, /^\/book(\/|$)/, /^\/s\//, /^\/find(\/|$)/, /^\/join(\/|$)/, /^\/demo(\/|$)/, /^\/signup(\/|$)/, /^\/$/, /^\/(privacy|terms|texting)$/, /^\/f\//, /^\/c\//, /^\/o\//, /^\/w\//, /^\/r\//, /^\/q\//, /^\/v\//, /^\/tv(\/|$)/, /^\/k$/, /^\/hvk(\/paid)?$/, /^\/api\/screens\//, /^\/api\/twilio\//, /^\/api\/shopify\/(callback|webhooks)$/];

/**
 * Edge middleware (not proxy.ts): the Cloudflare/OpenNext build supports Edge
 * middleware reliably, while Node "proxy" support is still experimental there.
 *
 * Keeps the Supabase session cookie fresh and sends signed-out visitors to
 * /app/login. Pages still check the user themselves; this is the first gate.
 */
/** HQ pages anyone can open (sign-in, password setup, the app manifest). */
const HQ_PUBLIC = [/^\/hq\/login$/, /^\/hq\/setup\//, /^\/hq\/manifest\.webmanifest$/];

export async function middleware(request: NextRequest) {
  const url = supabaseUrlOrNull();
  const key = supabasePublicKeyOrNull();
  const path = request.nextUrl.pathname;
  const where = hqHost(request.headers.get("x-forwarded-host") ?? request.headers.get("host"));
  const isHq = path === "/hq" || path.startsWith("/hq/");

  // Chairvana HQ lives only on hq.chairvana.app: the public site never serves it,
  // and the HQ address serves nothing else.
  if (isHq && where === "public") return new NextResponse("Not found", { status: 404 });
  // On the HQ address, the salon app opens only for support access (checked by the page itself).
  const supportPath = path.startsWith("/app/") && !path.startsWith("/app/login");
  if (where === "hq" && !isHq && !supportPath && !path.startsWith("/auth/") && !path.startsWith("/api/") && !path.startsWith("/_next/")) {
    const to = request.nextUrl.clone();
    to.pathname = path.startsWith("/app/login") ? "/hq/login" : "/hq";
    to.search = "";
    return NextResponse.redirect(to);
  }

  const isPublic = isHq ? HQ_PUBLIC.some((p) => p.test(path)) : PUBLIC.some((p) => p.test(path)) || shortSlug(path) !== null;

  // Before Supabase is configured (local preview), leave pages open.
  if (!url || !key) return NextResponse.next();

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  if (!data?.claims && !isPublic) {
    const to = request.nextUrl.clone();
    to.pathname = isHq || where === "hq" ? "/hq/login" : "/app/login";
    to.search = "";
    return NextResponse.redirect(to);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|sw.js|manifest.webmanifest|.*\\.(?:png|jpg|jpeg|svg|webp|ico)$).*)"],
};
