"use client";

export default function PrintNow() {
  return <button onClick={() => window.print()} className="rounded-full bg-foreground px-4 py-1.5 font-semibold text-background">Print</button>;
}
