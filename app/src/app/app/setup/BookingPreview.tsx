import Link from "next/link";
import { PhonePreview } from "@/components/PhonePreview";
import { getContext } from "@/lib/context";

/** The client's phone booking screen, as it will look. */
export async function BookingPreview() {
  const ctx = await getContext();
  const { data: b } = await ctx.supabase.from("businesses").select("slug").eq("id", ctx.business.id).single();
  return (
    <section className="space-y-2 rounded-2xl border border-line bg-surface p-4" aria-labelledby="phone-title">
      <h2 id="phone-title" className="text-lg font-semibold">What clients see</h2>
      <PhonePreview />
      {b?.slug && <p className="text-sm"><Link href={`/s/${b.slug}`} className="underline">Open your salon page</Link></p>}
    </section>
  );
}
