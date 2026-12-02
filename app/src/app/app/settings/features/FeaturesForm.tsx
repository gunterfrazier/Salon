"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { followGroupDefaults, saveFeatures } from "./actions";

type Item = { key: string; group: string; label: string; hint: string; requires: string[]; needs: { label: string; href: string }[] };

export default function FeaturesForm({ features, on: initial, legacy, group }: {
  features: Item[];
  on: string[];
  legacy: boolean;
  group: { name: string; on: string[]; overrides: number } | null;
}) {
  const [scope, setScope] = useState<"salon" | "group">("salon");
  const [on, setOn] = useState(() => new Set(initial));
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const label = (k: string) => features.find((f) => f.key === k)?.label ?? k;

  const switchScope = (next: "salon" | "group") => {
    setScope(next);
    setOn(new Set(next === "group" && group ? group.on : initial));
    setMessage(null);
  };
  const toggle = (f: Item, value: boolean) => {
    const next = new Set(on);
    if (value) {
      next.add(f.key);
      f.requires.forEach((r) => next.add(r));
    } else {
      next.delete(f.key);
      // What needs this one goes off with it.
      features.filter((x) => x.requires.includes(f.key)).forEach((x) => next.delete(x.key));
    }
    setOn(next);
    setMessage(null);
  };
  const save = () => start(async () => {
    const r = await saveFeatures({ scope, on: [...on] });
    setMessage(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error });
  });
  const groups = [...new Set(features.map((f) => f.group))];

  return (
    <main className="mx-auto max-w-2xl space-y-5 px-4 py-6 pb-28">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold">Features</h1>
        <p className="text-sm text-muted">Choose what your salon uses. Turned-off features leave your team&apos;s menus and the client pages. Nothing is deleted: turn one back on and everything comes back.</p>
        {legacy && <p className="text-sm text-muted">Everything is on today. Save once to start choosing.</p>}
        <p className="text-sm"><Link href="/app/setup" className="font-semibold underline">Review setup</Link> walks through these with your salon&apos;s details.</p>
      </header>

      {group && (
        <fieldset className="space-y-2 rounded-2xl border border-line bg-surface p-4">
          <legend className="px-1 text-sm font-semibold">Apply to</legend>
          <label className="flex items-center gap-2 text-sm"><input type="radio" name="scope" checked={scope === "salon"} onChange={() => switchScope("salon")} /> Just this location</label>
          <label className="flex items-center gap-2 text-sm"><input type="radio" name="scope" checked={scope === "group"} onChange={() => switchScope("group")} /> Every location in {group.name} (the starting point for each)</label>
          {scope === "salon" && group.overrides > 0 && (
            <button type="button" className="text-sm underline" disabled={pending} onClick={() => start(async () => {
              const r = await followGroupDefaults();
              setMessage(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error });
            })}>Follow {group.name}&apos;s choices instead ({group.overrides} different here)</button>
          )}
        </fieldset>
      )}

      {groups.map((g) => (
        <section key={g} className="rounded-2xl border border-line bg-surface">
          <h2 className="px-4 pt-3 text-sm font-semibold text-muted">{g}</h2>
          <ul className="divide-y divide-line">
            {features.filter((f) => f.group === g).map((f) => (
              <li key={f.key} className="px-4 py-3">
                <label className="flex items-start gap-3">
                  <input type="checkbox" className="mt-1 size-5 shrink-0" checked={on.has(f.key)} onChange={(e) => toggle(f, e.target.checked)} />
                  <span className="min-w-0">
                    <span className="block font-semibold">{f.label}</span>
                    <span className="block text-sm text-muted">{f.hint}</span>
                    {f.requires.length > 0 && <span className="block text-xs text-muted">Needs {f.requires.map(label).join(", ")}.</span>}
                  </span>
                </label>
                {on.has(f.key) && f.needs.length > 0 && (
                  <ul className="mt-2 space-y-1 pl-8 text-sm">
                    {f.needs.map((n) => <li key={n.href + n.label}>Still needed: <Link href={n.href} className="underline">{n.label}</Link></li>)}
                  </ul>
                )}
                {!on.has(f.key) && initial.includes(f.key) && scope === "salon" && (
                  <p className="mt-2 pl-8 text-xs text-muted">Turning this off keeps its records. You can still open its pages to finish anything under way, like refunds or open orders.</p>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface p-3 [body:has(.tabbar)_&]:bottom-[5.25rem]">
        <div className="mx-auto flex max-w-2xl items-center gap-3">
          <button type="button" onClick={save} disabled={pending} className="staff-primary">{pending ? "Saving…" : "Save features"}</button>
          {message && <p role={message.ok ? "status" : "alert"} className={`text-sm ${message.ok ? "" : "font-semibold text-red-700 dark:text-red-300"}`}>{message.text}</p>}
        </div>
      </div>
    </main>
  );
}
