import { campaignLink } from "@/lib/promo/campaign";
import { promoLabel, type Promo } from "@/lib/promo/promo";
import { formatDay } from "@/lib/time/zone";

export default function PublicOffer({ slug, offer }: { slug: string; offer: Promo }) {
  return <aside aria-label="Appointment offer" className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-surface p-4">
    <div className="space-y-1">
      <p className="text-lg font-semibold">{promoLabel(offer)} {offer.serviceIds ? "select services" : "your salon visit"}</p>
      {offer.description && <p className="text-sm">{offer.description}</p>}
      <p className="text-sm text-muted">
        {offer.newClientsOnly ? "For new clients. " : ""}
        {offer.endsOn && `For appointments through ${formatDay(offer.endsOn, { month: "long", day: "numeric" })}.`}
      </p>
    </div>
    <a href={campaignLink(`/s/${slug}`, offer.code, "salon")} className="booking-continue inline-flex min-h-11 items-center rounded-xl px-4 text-sm font-semibold">Book with offer</a>
  </aside>;
}
