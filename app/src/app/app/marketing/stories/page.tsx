import Link from "next/link";
import { StaffShell } from "@/components/StaffShell";
import { requirePermission } from "@/lib/context";
import { mediaUrl } from "@/lib/media";
import { storyState } from "@/lib/portfolio/rules";
import { createAdminClient } from "@/lib/supabase/admin";
import StoriesView from "./StoriesView";

export const metadata = { title: "Featured looks" };
export const dynamic = "force-dynamic";

/** Portfolio stories: write them, record the client's OK, publish, or take them down. */
export default async function StoriesPage() {
  const ctx = await requirePermission("settings.salon");
  const db = createAdminClient();
  const id = ctx.business.id;
  const [{ data: stories }, { data: staff }, { data: services }, { data: products }, { data: photos }, { data: b }] = await Promise.all([
    db.from("portfolio_stories").select("id,slug,title,subtitle,staff_id,service_id,goal,approach,aftercare,before_path,after_path,product_ids,consent_at,consent_note,consent_withdrawn_at,published_at").eq("business_id", id).order("created_at", { ascending: false }),
    db.from("staff").select("id,display_name").eq("business_id", id).eq("active", true).order("display_name"),
    db.from("services").select("id,name").eq("business_id", id).eq("archived", false).order("name"),
    db.from("products").select("id,name,brand").eq("business_id", id).eq("archived", false).eq("storefront_listed", true).order("name").limit(300),
    db.from("salon_photos").select("id,path,caption").eq("business_id", id).order("created_at", { ascending: false }).limit(60),
    db.from("businesses").select("slug").eq("id", id).single(),
  ]);
  return (
    <StaffShell current="/app/marketing">
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-4">
        <p className="text-sm"><Link href="/app/marketing" className="underline">← Marketing</Link></p>
        <header>
          <h1 className="font-display text-3xl">Featured looks</h1>
          <p className="text-sm text-muted">Turn great work into a page clients can book from. A look is public only while the client&apos;s OK is on record; if they change their mind, take it down and its photos are deleted.</p>
        </header>
        <StoriesView
          salonSlug={(b?.slug as string | null) ?? null}
          stories={(stories ?? []).map((s) => ({
            id: s.id as string, slug: s.slug as string, title: s.title as string, subtitle: (s.subtitle as string | null) ?? "",
            staffId: (s.staff_id as string | null) ?? "", serviceId: (s.service_id as string | null) ?? "",
            goal: (s.goal as string | null) ?? "", approach: (s.approach as string | null) ?? "", aftercare: (s.aftercare as string | null) ?? "",
            beforePath: s.before_path as string | null, afterPath: s.after_path as string,
            beforeUrl: mediaUrl(s.before_path as string | null), afterUrl: mediaUrl(s.after_path as string),
            productIds: (s.product_ids as string[]) ?? [], consentAt: s.consent_at as string | null, consentNote: (s.consent_note as string | null) ?? "",
            state: storyState({ publishedAt: s.published_at as string | null, consentWithdrawnAt: s.consent_withdrawn_at as string | null }),
          }))}
          staff={(staff ?? []).map((x) => ({ id: x.id as string, name: x.display_name as string }))}
          services={(services ?? []).map((x) => ({ id: x.id as string, name: x.name as string }))}
          products={(products ?? []).map((x) => ({ id: x.id as string, name: [x.brand, x.name].filter(Boolean).join(" ") }))}
          gallery={(photos ?? []).map((p) => ({ path: p.path as string, url: mediaUrl(p.path as string)!, caption: (p.caption as string | null) ?? "" }))}
        />
      </main>
    </StaffShell>
  );
}
