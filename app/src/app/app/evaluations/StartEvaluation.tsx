"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { startEvaluation } from "./actions";

const field = "mt-1 w-full rounded-xl border border-line bg-background px-3 py-2";

/** Pick who, which template and the period; opens the draft. */
export default function StartEvaluation({ team, templates }: { team: { id: string; name: string }[]; templates: { id: string; name: string; from: string; to: string }[] }) {
  const router = useRouter();
  const [staffId, setStaffId] = useState("");
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? "");
  const t = templates.find((x) => x.id === templateId);
  const [from, setFrom] = useState(t?.from ?? "");
  const [to, setTo] = useState(t?.to ?? "");
  const [error, setError] = useState("");
  const [busy, start] = useTransition();

  if (!team.length) return <p className="rounded-2xl border border-line bg-surface p-4 text-sm text-muted">Add team members under Team to evaluate them.</p>;

  return (
    <form
      className="grid gap-3 rounded-2xl border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-5"
      onSubmit={(e) => {
        e.preventDefault();
        setError("");
        start(async () => {
          const r = await startEvaluation({ staffId, templateId, from, to });
          if (!r.ok) setError(r.error);
          else router.push(`/app/evaluations/${r.id}`);
        });
      }}
    >
      <h2 className="font-semibold sm:col-span-2 lg:col-span-5">Start an evaluation</h2>
      <label className="text-sm">Team member
        <select className={field} required value={staffId} onChange={(e) => setStaffId(e.target.value)}>
          <option value="">Pick…</option>
          {team.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </label>
      <label className="text-sm">Template
        <select className={field} value={templateId} onChange={(e) => {
          setTemplateId(e.target.value);
          const n = templates.find((x) => x.id === e.target.value);
          if (n) { setFrom(n.from); setTo(n.to); }
        }}>
          {templates.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
      </label>
      <label className="text-sm">From<input type="date" className={field} value={from} onChange={(e) => setFrom(e.target.value)} required /></label>
      <label className="text-sm">To<input type="date" className={field} value={to} onChange={(e) => setTo(e.target.value)} required /></label>
      <div className="flex items-end">
        <button disabled={busy || !staffId} className="w-full rounded-full bg-foreground px-4 py-2 text-sm font-semibold text-background disabled:opacity-50">{busy ? "Starting…" : "Start"}</button>
      </div>
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300 sm:col-span-2 lg:col-span-5">{error}</p>}
    </form>
  );
}
