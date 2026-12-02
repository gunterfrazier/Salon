import { notFound } from "next/navigation";
import PrintActions from "@/components/PrintActions";
import PrintSizes from "@/components/PrintSizes";
import QRCode from "@/components/QRCode";
import { requirePermission } from "@/lib/context";
import { money, showCode } from "@/lib/print/documents";
import { loadGiftCard } from "@/lib/print/load";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata = { title: "Gift card" };
export const dynamic = "force-dynamic";

const SIZES = [
  { key: "card", label: "Wallet card (3.375 × 2.125 in)" },
  { key: "half", label: "Half page (5.5 × 8.5 in)" },
  { key: "full", label: "Full page" },
];

/** A printable gift card: wallet size for card stock or a card printer, a half-page gift insert, or a full page. Receipt printers print a slip. */
export default async function GiftCardPrint({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ size?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const ctx = await requirePermission("sell");
  const c = await loadGiftCard(createAdminClient(), ctx.business, id);
  if (!c) notFound();
  const size = SIZES.some((s) => s.key === sp.size) ? sp.size! : "card";
  const page = size === "card" ? "3.375in 2.125in" : size === "half" ? "5.5in 8.5in" : "letter";
  const small = size === "card";
  return (
    <main className="min-h-dvh bg-neutral-200 py-6 text-black print:bg-white print:py-0">
      <style>{`@page { size: ${page}; margin: 0 } @media print { .no-print { display: none !important } body { background: #fff } }`}</style>
      <PrintSizes base={`/app/sell/gift-cards/${id}`} current={size} sizes={SIZES} />
      <article className="mx-auto flex flex-col items-center justify-center bg-white text-center shadow-xl print:shadow-none"
        style={small ? { width: "3.375in", height: "2.125in", padding: "0.14in" } : size === "half" ? { width: "5.5in", height: "8.5in", padding: "0.6in" } : { width: "8.5in", minHeight: "11in", padding: "1in" }}>
        <p style={{ fontSize: small ? "6pt" : "11pt", letterSpacing: "0.25em" }} className="uppercase">Gift card</p>
        <h1 className="font-display" style={{ fontSize: small ? "12pt" : "26pt", lineHeight: 1.1 }}>{c.salon.name}</h1>
        {c.recipient && <p style={{ fontSize: small ? "7pt" : "14pt", marginTop: small ? 2 : 12 }}>For {c.recipient}</p>}
        <p className="font-bold" style={{ fontSize: small ? "18pt" : "44pt", lineHeight: 1.1, marginTop: small ? 2 : 10 }}>{money(c.amountCents)}</p>
        {c.message && !small && <p className="italic" style={{ fontSize: "13pt", marginTop: 12 }}>“{c.message}”</p>}
        <div className="flex items-center gap-3" style={{ marginTop: small ? 4 : 18 }}>
          <div>
            <p style={{ fontSize: small ? "5.5pt" : "10pt" }}>Code</p>
            <p className="font-mono font-bold" style={{ fontSize: small ? "10pt" : "22pt", letterSpacing: "0.12em" }}>{showCode(c.code)}</p>
          </div>
          {c.checkUrl && <QRCode text={c.checkUrl} className={small ? "size-[0.55in]" : "size-[1.2in]"} label="Salon booking page" />}
        </div>
        <p style={{ fontSize: small ? "5pt" : "9pt", marginTop: small ? 3 : 18 }} className="text-neutral-700">
          Show this code when you pay. Not redeemable for cash.{c.expires ? ` Use by ${c.expires}.` : ""}{c.salon.phone ? ` ${c.salon.phone}` : ""}
        </p>
      </article>
      <p className="no-print mt-3 text-center text-sm text-neutral-700 print:hidden">{c.status === "void" ? "This card was cancelled." : `Balance now: ${money(c.balanceCents)}`}</p>
      <div className="mx-auto max-w-xl px-4"><PrintActions kind="gift_card" payload={{ card: id }} /></div>
      <p className="no-print mt-2 text-center text-xs text-neutral-600 print:hidden">On a receipt printer, Print makes a gift slip with the code. For plastic cards, print the wallet size on a card printer or card stock.</p>
    </main>
  );
}
