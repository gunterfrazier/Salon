import Link from "next/link";
import { AppNav } from "@/components/AppNav";
import { requirePermission } from "@/lib/context";
import SalonProfileForm from "./SalonProfileForm";
import BrandingForm from "./BrandingForm";
import { branding } from "@/lib/branding";
import { mediaUrl } from "@/lib/media";

export const metadata = { title: "Salon profile" };
export const dynamic = "force-dynamic";

export default async function SalonSettingsPage() {
  const ctx = await requirePermission("settings.salon");
  const [{ data: b }, { data: photos }, { data: staff }] = await Promise.all([
    ctx.supabase.from("businesses").select("name,slug,street,city,state,zip,phone,about,listed,status,lat,lng,branding").eq("id", ctx.business.id).single(),
    ctx.supabase.from("salon_photos").select("id,path,caption,staff(display_name)").eq("business_id", ctx.business.id).order("sort").order("created_at", { ascending: false }).limit(60),
    ctx.supabase.from("staff").select("id,display_name").eq("business_id", ctx.business.id).eq("active", true).eq("bookable", true).order("sort"),
  ]);
  const look = branding(b?.branding);
  const setup = [
    { label: "Set up services", href: "/app/settings/services", detail: "Check prices, durations, packages, and which services guests can book online." },
    { label: "Set salon hours", href: "/app/settings/schedule", detail: "Review weekly hours, stylists’ hours, holidays, and booking notice." },
    { label: "Review booking policies", href: "/app/settings/policies", detail: "Set deposits, cancellation fees, and no-show rules." },
    { label: "Set up payments", href: "/app/settings/payments", detail: "Connect the payment options clients can use for deposits." },
    { label: "Review confirmations and reminders", href: "/app/settings/notifications", detail: "Check channels, quiet hours, and waitlist messages before you publish." },
    { label: "Import your clients", href: "/app/clients/import", detail: "Map CSV fields, review duplicates, and use the visit count or mark returning clients where appropriate." },
    { label: "Transfer future appointments", href: "/app/calendar", detail: "Re-enter upcoming bookings and blocks manually. Review existing deposits and avoid sending a duplicate confirmation before you share the new link." },
  ];
  return (
    <>
      <AppNav current="/app/settings/salon" businessName={ctx.business.name} />
      {ctx.staff.role === "owner" && (
        <section aria-labelledby="setup-title" className="mx-auto max-w-2xl px-4 pt-6">
          <details className="rounded-xl border border-line bg-surface p-4">
            <summary id="setup-title" className="cursor-pointer text-lg font-semibold">Set up online booking</summary>
            <ol className="mt-3 list-decimal space-y-2 pl-5">
              {setup.map((step) => <li key={step.href}><Link href={step.href} className="font-semibold underline">{step.label}</Link><p className="text-sm text-muted">{step.detail}</p></li>)}
              <li>
                <p className="font-semibold">Share your salon link</p>
                <p className="text-sm text-muted">Save your address below, check the public booking page after approval, then share it with clients. The directory listing is optional.</p>
                {b?.status === "approved" && b.slug && <Link href={`/s/${b.slug}`} className="text-sm underline">Open saved salon page</Link>}
              </li>
            </ol>
          </details>
        </section>
      )}
      <SalonProfileForm
        initial={{ name: b?.name ?? "", slug: b?.slug ?? "", street: b?.street ?? "", city: b?.city ?? "", state: b?.state ?? "", zip: b?.zip ?? "", phone: b?.phone ?? "", about: b?.about ?? "", listed: b?.listed ?? true }}
        status={b?.status ?? "approved"}
        located={b?.lat != null}
      />
      <BrandingForm
        name={b?.name ?? ctx.business.name}
        accent={look.accent}
        logoUrl={mediaUrl(look.logoPath)}
        coverUrl={mediaUrl(look.coverPath)}
        logoStyle={look.logoStyle}
        logoTint={look.logoTint}
        photos={(photos ?? []).map((p) => ({ id: p.id, url: mediaUrl(p.path)!, caption: p.caption, staff: (p.staff as unknown as { display_name: string } | null)?.display_name ?? null }))}
        stylists={(staff ?? []).map((x) => ({ id: x.id, name: x.display_name }))}
      />
    </>
  );
}
