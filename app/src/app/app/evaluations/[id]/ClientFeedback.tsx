import type { Feedback } from "@/lib/evaluations/values";

/** What clients said about the stylist in their surveys for the period. No client names. */
export default function ClientFeedback({ feedback }: { feedback?: Feedback }) {
  if (!feedback || (!feedback.stats.some((s) => s.count) && !feedback.comments.length)) return null;
  return (
    <section className="space-y-2">
      <h2 className="font-semibold">What clients said</h2>
      <p className="text-xs text-muted">From the stylist section of client surveys finished in this period. Client names aren&rsquo;t shown.</p>
      <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
        {feedback.stats.filter((s) => s.count).map((s) => (
          <li key={s.key} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
            <span className="min-w-48 flex-1">{s.label}<span className="block text-xs text-muted">{s.count} answered</span></span>
            {s.type === "rating" ? <span className="font-semibold tabular-nums">{s.avg ?? "—"} / 5</span> : (
              <span className="flex flex-wrap justify-end gap-1.5 text-xs">{s.dist.filter((d) => d.count).map((d) => <span key={d.answer} className="rounded-full bg-background px-2 py-1">{d.answer}: <strong>{Math.round((d.count / s.count) * 100)}%</strong></span>)}</span>
            )}
          </li>
        ))}
      </ul>
      {feedback.comments.length > 0 && (
        <ul className="space-y-1.5 rounded-2xl border border-line bg-surface p-3 text-sm">
          {feedback.comments.slice(0, 12).map((c, i) => <li key={i}>&ldquo;{c}&rdquo;</li>)}
        </ul>
      )}
    </section>
  );
}
