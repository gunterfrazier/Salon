import { notFound } from "next/navigation";
import PrintActions from "@/components/PrintActions";
import { getContext } from "@/lib/context";
import { money } from "@/lib/print/documents";
import { loadReceipt } from "@/lib/print/load";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata = { title: "Receipt" };
export const dynamic = "force-dynamic";

/** Printable receipt for a visit (?appointment=) or a quick sale (?sale=). Sized for 80 mm receipt paper; 58 mm with ?w=58. */
export default async function ReceiptPage({ searchParams }: { searchParams: Promise<{ appointment?: string; sale?: string; w?: string }> }) {
  const sp = await searchParams;
  const ctx = await getContext();
  const r = await loadReceipt(createAdminClient(), ctx.business, { appointment: sp.appointment, sale: sp.sale });
  if (!r) notFound();
  const mm = sp.w === "58" ? 58 : 80;
  const total = r.subtotal + r.tip;
  return (
    <main className="receipt mx-auto my-4 w-full bg-white p-4 font-mono text-[13px] leading-snug text-black shadow-md print:my-0 print:shadow-none" style={{ maxWidth: `${mm}mm` }}>
      <style>{`@media print { @page { size: ${mm}mm auto; margin: 3mm; } body { background: #fff; } .no-print { display: none; } } .receipt td { padding: 1px 0; vertical-align: top; }`}</style>
      <h1 className="text-center text-base font-bold">{r.salon.name}</h1>
      {r.salon.address && <p className="text-center">{r.salon.address}</p>}
      {r.salon.phone && <p className="text-center">{r.salon.phone}</p>}
      <p className="mt-1 text-center">{r.when}</p>
      {r.client && <p className="text-center">{r.client}</p>}
      <hr className="my-2 border-dashed border-black" />
      <table className="w-full">
        <tbody>
          {r.lines.map((l, i) => <tr key={i}><td>{l.name}</td><td className="pl-2 text-right whitespace-nowrap">{money(l.cents)}</td></tr>)}
          {r.tip > 0 && <tr><td>Tip</td><td className="text-right">{money(r.tip)}</td></tr>}
          <tr className="font-bold"><td className="pt-1">Total</td><td className="pt-1 text-right">{money(total)}</td></tr>
          {r.deposit > 0 && <tr><td>Deposit paid earlier</td><td className="text-right">−{money(r.deposit)}</td></tr>}
          {r.paid.map((p) => <tr key={p.method}><td>Paid ({p.method})</td><td className="text-right">−{money(p.cents)}</td></tr>)}
          {r.refunded > 0 && <tr><td>Refund issued</td><td className="text-right">{money(r.refunded)}</td></tr>}
          {r.owed > 0 && <tr className="font-bold"><td>Balance due</td><td className="text-right">{money(r.owed)}</td></tr>}
        </tbody>
      </table>
      <hr className="my-2 border-dashed border-black" />
      {r.footer && <p className="text-center">{r.footer}</p>}
      <p className="text-center">Thank you!</p>
      <PrintActions kind="receipt" payload={sp.appointment ? { appointment: sp.appointment } : { sale: sp.sale }} />
    </main>
  );
}
