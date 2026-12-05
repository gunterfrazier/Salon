import { BrandMark } from "@/components/Brand";

/** The frame around HQ sign-in pages. */
export default function AuthCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="flex min-h-[100dvh] items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm space-y-5">
        <div className="flex items-center justify-center gap-2">
          <BrandMark className="h-7 w-auto dark:text-water" />
          <span className="text-lg font-semibold">Chairvana HQ</span>
        </div>
        <section className="space-y-4 rounded-2xl border border-line bg-surface p-5">
          <h1 className="text-xl font-semibold">{title}</h1>
          {children}
        </section>
        <p className="text-center text-xs text-muted">For Chairvana and Hairvana employees only. Every sign-in and change is recorded.</p>
      </div>
    </main>
  );
}
