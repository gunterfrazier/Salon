"use client";

import { useState, useTransition } from "react";
import { SCOPES, type PolicyScope, type Scope } from "@/lib/staff/sharing";
import { savePolicyScope } from "./scope-actions";

const select = "w-full rounded-lg border border-line bg-background px-3 py-2.5 text-base";
const ROWS: { key: keyof PolicyScope; label: string; hint: string }[] = [
  { key: "sick", label: "Sick-day substitutes and discounts", hint: "Not covered: their clients just get a link to rebook with them." },
  { key: "ownPrices", label: "Stylists' own prices and times", hint: "Turned on in Services. Not covered: they use the menu's prices." },
];

/** Which kind of stylist each policy covers: commission/hourly employees, booth renters, or both. */
export default function PolicyScopeForm({ initial }: { initial: PolicyScope }) {
  const [scope, setScope] = useState(initial);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const save = () => start(async () => {
    const r = await savePolicyScope(scope);
    setMsg(r.ok ? "Saved." : r.error);
  });
  return (
    <section className="mx-auto mt-6 max-w-2xl space-y-3 px-4">
      <div>
        <h2 className="text-lg font-semibold">Who these policies apply to</h2>
        <p className="text-sm text-muted">Booth renters run their own business, so some salon policies may only fit your commission and hourly team. Walk-ins and who keeps the clients have their own choices on their pages.</p>
      </div>
      {ROWS.map((r) => (
        <label key={r.key} className="block space-y-1 rounded-xl border border-line bg-surface p-3 text-sm">
          <span className="font-semibold">{r.label}</span>
          <select value={scope[r.key]} onChange={(e) => setScope({ ...scope, [r.key]: e.target.value as Scope })} className={select}>
            {SCOPES.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
          </select>
          <span className="block text-muted">{r.hint}</span>
        </label>
      ))}
      {msg && <p role="status" className="text-sm font-semibold">{msg}</p>}
      <button onClick={save} disabled={pending} className="rounded-lg bg-foreground px-4 py-2.5 font-semibold text-background disabled:opacity-60">{pending ? "Saving…" : "Save"}</button>
    </section>
  );
}
