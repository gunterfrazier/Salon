import { StaffPageHeader } from "@/components/StaffPageHeader";
import { StaffShell } from "@/components/StaffShell";
import { requirePermission } from "@/lib/context";
import { mergeMethods } from "@/lib/payments/settings";
import PaymentSettings from "./PaymentSettings";
import Link from "next/link";

export const metadata = { title: "Payments" };
export const dynamic = "force-dynamic";

export default async function PaymentsPage() {
  const ctx = await requirePermission("settings.payments");
  return (
    <StaffShell current="/app/settings/payments">
      <main className="mx-auto max-w-2xl px-4 py-8">
        <StaffPageHeader title="Payments" />
        <p className="mt-1 text-muted">Switch on the ways clients can pay you. Change them any time to see what works best.</p>
        <div className="mt-6">
          <PaymentSettings methods={mergeMethods(ctx.business.payment_methods)} />
        </div>
        <p className="mt-8 text-sm text-muted">
          Deposits, cancellation fees and no-show rules are under <Link href="/app/settings/policies" className="underline">Policies</Link>.
        </p>
      </main>
    </StaffShell>
  );
}
