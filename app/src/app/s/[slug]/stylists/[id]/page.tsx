import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { accentStyle } from "@/lib/branding";
import { loadSalonProfile } from "@/lib/data/salon-profile";
import { formatMinutes, parseHHMM, WEEKDAY_KEYS } from "@/lib/time/zone";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string; id: string }> };

const DAY = { sun: "Sun", mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat" } as const;

async function load(slug: string, id: string) {
  const s = await loadSalonProfile(slug);
  const x = s?.stylists.find((st) => st.id === id && st.profilePublic);
  return s && x ? { s, x } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, id } = await params;
  const r = await load(slug, id);
  if (!r) return { title: "Stylist not found" };
  return { title: `${r.x.name} · ${r.s.name}`, description: r.x.bio ?? `Book with ${r.x.name} at ${r.s.name}.` };
}

/** A stylist's public profile: who they are, what they do, their work, and a booking link. */
export default async function StylistProfilePage({ params }: Props) {
  const { slug, id } = await params;
  const r = await load(slug, id);
  if (!r) notFound();
  const { s, x } = r;
  const first = x.name.split(" ")[0];
  const hours = x.hours ?? s.hours;
  const typical = WEEKDAY_KEYS.map((d) => ({ d, h: hours?.[d] ?? null })).filter((v) => v.h);
  const looks = s.stories.filter((st) => st.staffId === x.id);
  const photos = s.photos.filter((p) => p.staffId === x.id).slice(0, 9);
  const services = s.services.filter((sv) => !x.serviceIds || x.serviceIds.includes(sv.id)).slice(0, 12);
  return (
    <main className="mx-auto max-w-2xl space-y-8 px-4 py-6 pb-28" style={accentStyle(s.branding)}>
      <p className="text-sm"><Link href={`/s/${s.slug}#team`} className="underline">← {s.name}</Link></p>
      <header className="space-y-2">
        <h1 className="font-display text-4xl">{x.name}</h1>
        {x.title && <p className="text-lg text-muted">{x.title}</p>}
        {x.specialties.length > 0 && <p className="text-sm">{x.specialties.join(" · ")}</p>}
        {x.bio && <p className="whitespace-pre-line">{x.bio}</p>}
        <Link href={`/s/${s.slug}/book?staff=${x.id}`} className="booking-continue inline-flex min-h-11 items-center rounded-xl px-5 py-2 font-semibold">Book with {first}</Link>
      </header>

      {typical.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-display text-2xl">Typical hours</h2>
          <ul className="grid grid-cols-2 gap-1 text-sm sm:grid-cols-3">
            {typical.map(({ d, h }) => <li key={d}><span className="font-semibold">{DAY[d]}</span> {formatMinutes(parseHHMM(h![0]))}–{formatMinutes(parseHHMM(h![1]))}</li>)}
          </ul>
          <p className="text-xs text-muted">Actual openings show when you book.</p>
        </section>
      )}

      {looks.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-2xl">Selected work</h2>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {looks.map((st) => (
              <li key={st.slug}>
                <Link href={`/s/${s.slug}/looks/${st.slug}`} className="block space-y-1">
                  {/* eslint-disable-next-line @next/next/no-img-element -- salon's own photos */}
                  <img src={st.afterUrl} alt={st.title} className="aspect-[4/5] w-full rounded-2xl object-cover" loading="lazy" />
                  <span className="block text-sm font-semibold">{st.title}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {photos.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-2xl">{looks.length ? "More photos" : "Selected work"}</h2>
          <ul className="grid grid-cols-3 gap-2">
            {photos.map((p) => (
              <li key={p.id}>
                {/* eslint-disable-next-line @next/next/no-img-element -- salon's own photos */}
                <img src={p.url} alt={p.caption ?? `Work by ${x.name}`} className="aspect-square w-full rounded-xl object-cover" loading="lazy" />
              </li>
            ))}
          </ul>
        </section>
      )}

      {services.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-display text-2xl">Services</h2>
          <ul className="divide-y divide-line">
            {services.map((sv) => (
              <li key={sv.id} className="flex items-center justify-between gap-3 py-2">
                <span>{sv.name}</span>
                <Link href={`/s/${s.slug}/book?services=${sv.id}&staff=${x.id}`} className="text-sm font-semibold underline">Book</Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
