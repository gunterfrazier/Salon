import { notFound } from "next/navigation";
import PrintActions from "@/components/PrintActions";
import PrintSizes from "@/components/PrintSizes";
import QRCode from "@/components/QRCode";
import { requireFeature, requirePermission } from "@/lib/context";
import { loadAppointmentCard } from "@/lib/print/load";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata = { title: "Appointment card" };
export const dynamic = "force-dynamic";

const SIZES = [
  { key: "card", label: "Business card (3.5 × 2 in)" },
  { key: "sheet", label: "Sheet of 10 (Avery 5371/8371)" },
];

/** "Your next visit" card: business-card size for card stock, or a sheet of ten. Receipt printers print a slip. */
export default async function AppointmentCardPage({ searchParams }: { searchParams: Promise<{ appointment?: string; size?: string }> }) {
  const sp = await searchParams;
  const ctx = await requirePermission(["booking.manage", "checkout"]);
  await requireFeature("printing");
  const a = sp.appointment ? await loadAppointmentCard(createAdminClient(), ctx.business, sp.appointment) : null;
  if (!a) notFound();
  const size = sp.size === "sheet" ? "sheet" : "card";
  const one = (
    <div className="flex h-[2in] w-[3.5in] flex-col justify-between overflow-hidden bg-white p-[0.15in] text-left text-black">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p style={{ fontSize: "6.5pt", letterSpacing: "0.2em" }} className="uppercase">Your next visit</p>
          <p className="font-display" style={{ fontSize: "11pt", lineHeight: 1.1 }}>{a.salon.name}</p>
        </div>
        {a.manageUrl && <QRCode text={a.manageUrl} className="size-[0.55in]" label="Salon page" />}
      </div>
      <div>
        {a.client && <p style={{ fontSize: "8pt" }}>{a.client}</p>}
        <p className="font-bold" style={{ fontSize: "10.5pt", lineHeight: 1.15 }}>{a.when}</p>
        <p style={{ fontSize: "8pt" }}>{[a.stylist && `with ${a.stylist}`, a.services.join(" + ")].filter(Boolean).join(" · ")}</p>
      </div>
      <p style={{ fontSize: "6.5pt" }} className="text-neutral-700">{[a.salon.phone, a.salon.address].filter(Boolean).join(" · ")}</p>
    </div>
  );
  return (
    <main className="min-h-dvh bg-neutral-200 py-6 print:bg-white print:py-0">
      <style>{`@page { size: ${size === "card" ? "3.5in 2in" : "letter"}; margin: ${size === "card" ? "0" : "0.5in 0.75in"} } @media print { .no-print { display: none !important } body { background: #fff } }`}</style>
      <PrintSizes base={`/app/print/appointment-card?appointment=${sp.appointment}`} current={size} sizes={SIZES} />
      {size === "card" ? <div className="mx-auto w-fit shadow-xl print:shadow-none">{one}</div> : (
        <div className="mx-auto grid w-[7in] grid-cols-2 bg-white shadow-xl print:shadow-none">
          {Array.from({ length: 10 }, (_, i) => <div key={i}>{one}</div>)}
        </div>
      )}
      <div className="mx-auto max-w-xl px-4"><PrintActions kind="appointment_card" payload={{ appointment: sp.appointment }} /></div>
    </main>
  );
}
