import type { Metadata } from "next";
import PrintButton from "@/app/app/receipt/PrintButton";

export const metadata: Metadata = { title: "Color consultation worksheet" };

const prompts = [
  "Client and appointment date",
  "Current color, condition, and relevant service history",
  "Target shade, finish, and reference photos",
  "Plan, timing, maintenance, and price discussed",
  "Patch test and salon consent follow-up",
  "Formula, developer, processing time, and stock needed",
  "What to record for the next appointment",
];

export default function ConsultationWorksheet() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-8 print:max-w-none print:bg-white print:text-black">
      <h1 className="text-3xl font-bold">Color consultation worksheet</h1>
      <p className="mt-2">Print a copy to use during your consultation and store it with your private salon records.</p>
      <ol className="my-6 space-y-4">
        {prompts.map((prompt) => (
          <li key={prompt}>
            <h2 className="font-semibold">{prompt}</h2>
            <div aria-hidden="true" className="h-12 border-b border-muted" />
          </li>
        ))}
      </ol>
      <div className="print:hidden"><PrintButton /></div>
    </main>
  );
}
