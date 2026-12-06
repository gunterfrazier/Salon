export const metadata = { title: "Payment received", robots: { index: false } };

/** Where a phone lands after paying for a kiosk order. */
export default function KioskPaid() {
  return (
    <main className="mx-auto grid min-h-dvh max-w-sm place-items-center p-6 text-center">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold">Thank you!</h1>
        <p className="text-muted">Your Hairvana order is paid. We&apos;ll email or text you when it&apos;s ready.</p>
      </div>
    </main>
  );
}
