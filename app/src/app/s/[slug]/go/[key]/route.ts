import { NextResponse, type NextRequest } from "next/server";
import { cleanLinks } from "@/lib/store/links";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/** A salon's external shop link: count the click, then go there. Only links the salon saved. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ slug: string; key: string }> }) {
  const { slug, key } = await params;
  const db = createAdminClient();
  const { data: b } = await db.from("businesses").select("id,store_settings").eq("slug", slug.toLowerCase()).eq("status", "approved").maybeSingle();
  const link = b ? cleanLinks((b.store_settings as { links?: unknown } | null)?.links).find((l) => l.key === key) : null;
  if (!b || !link) return NextResponse.redirect(new URL(`/s/${slug}`, _req.url));
  await db.from("link_clicks").insert({ business_id: b.id, link_key: link.key });
  return NextResponse.redirect(link.url);
}
