import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { accentStyle } from "@/lib/branding";
import { loadSalonProfile } from "@/lib/data/salon-profile";
import { money } from "@/lib/format";
import { mediaUrl } from "@/lib/media";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string; story: string }> };

/** Only published stories with the client's OK still on record. */
async function load(slug: string, storySlug: string) {
  const s = await loadSalonProfile(slug);
  if (!s) return null;
  const { data } = await createAdminClient().from("portfolio_stories")
    .select("title,subtitle,staff_id,service_id,goal,approach,aftercare,before_path,after_path,product_ids")
    .eq("business_id", s.id).eq("slug", storySlug).not("published_at", "is", null).is("consent_withdrawn_at", null).maybeSingle();
  return data ? { s, st: data } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, story } = await params;
  const r = await load(slug, story);
  if (!r) return { title: "Look not found" };
  const after = mediaUrl(r.st.after_path as string);
  return { title: `${r.st.title} · ${r.s.name}`, description: (r.st.subtitle as string | null) ?? undefined, openGraph: after ? { images: [{ url: after, alt: r.st.title as string }] } : undefined };
}

/** A featured look: the result, how it was done, how to keep it, and how to get it. */
export default async function LookPage({ params }: Props) {
  const { slug, story } = await params;
  const r = await load(slug, story);
  if (!r) notFound();
  const { s, st } = r;
  const stylist = s.stylists.find((x) => x.id === st.staff_id) ?? null;
  const service = s.services.find((x) => x.id === st.service_id) ?? null;
  const consult = s.services.find((x) => /consult/i.test(x.name)) ?? null;
  const ids = (st.product_ids as string[]) ?? [];
  const { data: products } = ids.length
    ? await createAdminClient().from("products").select("id,name,brand,price_cents,storefront_listed").eq("business_id", s.id).eq("archived", false).in("id", ids)
    : { data: [] };
  const before = mediaUrl(st.before_path as string | null);
  const after = mediaUrl(st.after_path as string)!;
  const bookQ = [service && `services=${service.id}`, stylist && `staff=${stylist.id}`].filter(Boolean).join("&");
  return (
    <main className="mx-auto max-w-2xl space-y-6 px-4 py-6 pb-28" style={accentStyle(s.branding)}>
      <p className="text-sm"><Link href={`/s/${s.slug}#portfolio`} className="underline">← {s.name}</Link></p>
      <header className="space-y-1">
        <h1 className="font-display text-4xl">{st.title as string}</h1>
        <p className="text-muted">{[st.subtitle as string | null, stylist && `Styled by ${stylist.name}`].filter(Boolean).join(" · ")}</p>
      </header>
      <div className={`grid gap-3 ${before ? "grid-cols-2" : ""}`}>
        {before && (
          <figure className="space-y-1">
            {/* eslint-disable-next-line @next/next/no-img-element -- salon's own photos */}
            <img src={before} alt={`Before: ${st.title}`} className="aspect-[4/5] w-full rounded-2xl object-cover" />
            <figcaption className="text-sm text-muted">Before</figcaption>
          </figure>
        )}
        <figure className="space-y-1">
          {/* eslint-disable-next-line @next/next/no-img-element -- salon's own photos */}
          <img src={after} alt={`After: ${st.title}`} className="aspect-[4/5] w-full rounded-2xl object-cover" />
          <figcaption className="text-sm text-muted">After</figcaption>
        </figure>
      </div>
      {(st.goal || st.approach) && (
        <div className="grid gap-4 sm:grid-cols-2">
          {st.goal && <section><h2 className="font-semibold">The goal</h2><p className="whitespace-pre-line text-sm">{st.goal as string}</p></section>}
          {st.approach && <section><h2 className="font-semibold">The approach</h2><p className="whitespace-pre-line text-sm">{st.approach as string}</p></section>}
        </div>
      )}
      {(st.aftercare || (products ?? []).length > 0) && (
        <section className="space-y-2 rounded-2xl border border-line bg-surface p-4">
          <h2 className="font-semibold">At home</h2>
          {st.aftercare && <p className="whitespace-pre-line text-sm">{st.aftercare as string}</p>}
          {(products ?? []).length > 0 && (
            <ul className="text-sm">
              {(products ?? []).map((p) => <li key={p.id as string}>{[p.brand, p.name].filter(Boolean).join(" ")}{p.price_cents != null ? ` · ${money(p.price_cents as number)}` : ""}</li>)}
            </ul>
          )}
        </section>
      )}
      <div className="flex flex-wrap gap-3">
        <Link href={`/s/${s.slug}/book${bookQ ? `?${bookQ}` : ""}`} className="booking-continue inline-flex min-h-11 items-center rounded-xl px-5 py-2 font-semibold">{service ? `Book ${service.name}` : "Book this look"}</Link>
        {consult && <Link href={`/s/${s.slug}/book?services=${consult.id}${stylist ? `&staff=${stylist.id}` : ""}`} className="inline-flex min-h-11 items-center rounded-xl border border-line px-5 py-2 font-semibold">Book a consultation</Link>}
        {s.shopOpen && (products ?? []).some((p) => p.storefront_listed) && <Link href={`/s/${s.slug}/shop?from=look:${story}`} className="inline-flex min-h-11 items-center rounded-xl border border-line px-5 py-2 font-semibold">Shop the routine</Link>}
      </div>
    </main>
  );
}
