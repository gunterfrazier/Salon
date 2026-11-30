import Link from "next/link";
import { sampleSalon } from "./sample";

export default function DemoPage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-10">
      <h1 className="text-4xl font-bold">{sampleSalon.name}</h1>
      <p className="mt-3 max-w-xl text-muted">See how a color appointment moves from the salon’s booking link to the stylist’s chair.</p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <Link href="/demo/book" className="rounded-2xl border border-line bg-surface p-5 hover:underline">
          <h2 className="text-lg font-semibold">Book as a client</h2>
          <p className="mt-2 text-sm text-muted">Select color and styling, choose a time, and try a sample deposit.</p>
        </Link>
        <Link href="/demo/stylist" className="rounded-2xl border border-line bg-surface p-5 hover:underline">
          <h2 className="text-lg font-semibold">Run the day as a stylist</h2>
          <p className="mt-2 text-sm text-muted">Review a formula and stock, check in a client, and finish the visit.</p>
        </Link>
      </div>
      <Link href="/demo/worksheet" className="mt-6 inline-block underline">Color consultation worksheet</Link>
    </main>
  );
}
