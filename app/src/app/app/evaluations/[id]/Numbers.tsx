import { fmtMetric, metricDef, targetText, verdict, type Compare, type TemplateMetric, type Verdict } from "@/lib/evaluations/catalog";
import type { MetricValues } from "@/lib/evaluations/values";

const MARK: Record<Verdict, { sym: string; cls: string; word: string }> = {
  ahead: { sym: "▲", cls: "text-emerald-700 dark:text-emerald-300", word: "better than" },
  even: { sym: "●", cls: "text-muted", word: "about the same as" },
  behind: { sym: "▼", cls: "text-amber-700 dark:text-amber-300", word: "short of" },
};

/** Their numbers next to the salon average, the goal and the benchmark. Goals are inputs while editing. */
export default function Numbers({ metrics, compare, mine, salon, onGoal }: {
  metrics: TemplateMetric[];
  compare: Compare;
  mine: MetricValues;
  salon: MetricValues;
  onGoal?: (key: string, field: "goal" | "benchmark", text: string) => void;
}) {
  if (!metrics.length) return null;
  const cell = (key: string, theirs: number | null | undefined, other: number | null | undefined, label: string) => {
    const d = metricDef(key)!;
    const v = verdict(d, theirs, other);
    return (
      <span className="tabular-nums">
        {fmtMetric(d.unit, other)}
        {v && <span className={`ml-1 text-xs ${MARK[v].cls}`} title={`Theirs is ${MARK[v].word} the ${label}`} aria-label={`theirs is ${MARK[v].word} the ${label}`}>{MARK[v].sym}</span>}
      </span>
    );
  };
  return (
    <section className="space-y-2">
      <h2 className="font-semibold">The numbers</h2>
      <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
        <table className="w-full min-w-[30rem] text-sm">
          <thead className="text-left text-xs text-muted">
            <tr className="border-b border-line">
              <th className="p-2 font-medium sm:p-2.5">Measure</th>
              <th className="p-2.5 text-right font-medium">Theirs</th>
              {compare.salon && <th className="p-2.5 text-right font-medium">Salon average</th>}
              {compare.goal && <th className="p-2.5 text-right font-medium">Goal</th>}
              {compare.benchmark && <th className="p-2.5 text-right font-medium">Benchmark</th>}
            </tr>
          </thead>
          <tbody>
            {metrics.map((m) => {
              const d = metricDef(m.key);
              if (!d) return null;
              const theirs = mine[m.key];
              const input = (field: "goal" | "benchmark") => (
                <input aria-label={`${d.label} ${field}`} inputMode="decimal" defaultValue={targetText(d.unit, m[field])} placeholder={d.unit === "money" ? "$" : d.unit === "percent" ? "%" : ""}
                  onChange={(e) => onGoal!(m.key, field, e.target.value)} className="w-20 rounded-lg border border-line bg-background px-2 py-1 text-right" />
              );
              return (
                <tr key={m.key} className="border-b border-line last:border-0">
                  <td className="p-2.5">
                    {d.label}
                    <span className="hidden text-xs text-muted sm:block">{d.help}{d.better === "lower" ? " · lower is better" : ""}</span>{d.better === "lower" && <span className="block text-xs text-muted sm:hidden">lower is better</span>}
                  </td>
                  <td className="p-2.5 text-right font-semibold tabular-nums">{fmtMetric(d.unit, theirs)}</td>
                  {compare.salon && <td className="p-2.5 text-right">{cell(m.key, theirs, salon[m.key], "salon average")}</td>}
                  {compare.goal && <td className="p-2.5 text-right">{onGoal ? input("goal") : cell(m.key, theirs, m.goal, "goal")}</td>}
                  {compare.benchmark && <td className="p-2.5 text-right">{onGoal ? input("benchmark") : cell(m.key, theirs, m.benchmark, "benchmark")}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted">▲ better · ● about the same · ▼ short. Salon average: totals are per stylist; rates are for the whole salon.</p>
    </section>
  );
}
