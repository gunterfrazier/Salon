import Link from "next/link";
import { StaffShell } from "@/components/StaffShell";
import { requirePermission } from "@/lib/context";
import SalonProfileForm from "./SalonProfileForm";
import BrandingForm from "./BrandingForm";
import { loadSalonForms } from "./load";
import { setupStatus } from "@/lib/setup/status";

export const metadata = { title: "Salon profile" };
export const dynamic = "force-dynamic";

export default async function SalonSettingsPage() {
  const ctx = await requirePermission("settings.salon");
  const { b, profile, brand } = await loadSalonForms(ctx);
  const setup = [
    { label: "Set up services", href: "/app/settings/services", detail: "Check prices, durations, packages, and which services guests can book online." },
    { label: "Set salon hours", href: "/app/settings/schedule", detail: "Review weekly hours, stylists’ hours, holidays, and booking notice." },
    { label: "Review booking policies", href: "/app/settings/policies", detail: "Set deposits, cancellation fees, and no-show rules." },
    { label: "Set up payments", href: "/app/settings/payments", detail: "Connect the payment options clients can use for deposits." },
    { label: "Review confirmations and reminders", href: "/app/settings/notifications", detail: "Check channels, quiet hours, and waitlist messages before you publish." },
    { label: "Import your clients", href: "/app/clients/import", detail: "Map CSV fields, review duplicates, and use the visit count or mark returning clients where appropriate." },
    { label: "Transfer future appointments", href: "/app/calendar", detail: "Re-enter upcoming bookings and blocks manually. Review existing deposits and avoid sending a duplicate confirmation before you share the new link." },
  ];
  const resume = ctx.staff.role === "owner" ? await setupStatus(ctx.business.id) : null;
  return (
    <StaffShell current="/app/settings/salon">
      {resume && (
        <p role="status" className="mx-auto mt-6 max-w-2xl px-4 text-sm">
          <span className="block rounded-xl border border-foreground bg-surface px-4 py-3">Your salon setup isn&apos;t finished. <Link href="/app/setup" className="font-semibold underline">Resume setup</Link></span>
        </p>
      )}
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
      <SalonProfileForm {...profile} />
      <BrandingForm {...brand} />
    </StaffShell>
  );
}
