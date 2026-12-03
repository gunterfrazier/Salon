"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { KIOSK_MODES } from "@/lib/kiosk/device";
import { lockThisTablet, revokeDevice } from "./actions";

const input = "w-full rounded-lg border border-line bg-background px-3 py-2.5 text-base";
const btn = "rounded-lg border border-line px-3 py-2 text-sm font-semibold hover:bg-background disabled:opacity-60";
const primary = "rounded-lg bg-foreground px-4 py-2.5 font-semibold text-background disabled:opacity-60";

export default function DevicesView({ devices }: { devices: { id: string; name: string; mode: string; paired: React.ReactNode; seen: React.ReactNode; revoked: boolean }[] }) {
  const [pending, start] = useTransition();
  const [form, setForm] = useState({ name: "", mode: "check_in", exitPin: "" });
  const [msg, setMsg] = useState<string | null>(null);
  const active = devices.filter((d) => !d.revoked);

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-4">
      <header>
        <h1 className="font-display text-3xl">Kiosk tablets</h1>
        <p className="text-sm"><Link href="/app/kiosk" className="underline">Open the check-in kiosk on this device</Link> (stays signed in) · <Link href="/app/screens" className="underline">Screens</Link></p>
        <p className="text-sm text-muted">Lock a shared tablet to one job. It has no staff sign-in, can&apos;t open the rest of the app, and only the exit PIN unlocks it. Turn off a lost tablet here.</p>
      </header>

      <section aria-labelledby="lock-h" className="space-y-3 rounded-2xl border border-line bg-surface p-4">
        <h2 id="lock-h" className="text-lg font-semibold">Lock this tablet</h2>
        <p className="text-sm text-muted">Do this on the tablet itself. You&apos;ll be signed out on it, and it will open the kiosk.</p>
        <form onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await lockThisTablet(form); if (r && !r.ok) setMsg(r.error); }); }} className="space-y-3">
          <label className="block space-y-1 text-sm">
            <span className="font-semibold">Name</span>
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={60} placeholder="Front door" className={input} />
          </label>
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold">What it&apos;s for</legend>
            {Object.entries(KIOSK_MODES).map(([k, m]) => (
              <label key={k} className="flex items-start gap-3 rounded-xl border border-line p-3 text-sm">
                <input type="radio" name="mode" value={k} checked={form.mode === k} onChange={() => setForm({ ...form, mode: k })} className="mt-1 size-4" />
                <span><span className="font-semibold">{m.label}</span><span className="block text-muted">{m.hint}</span></span>
              </label>
            ))}
          </fieldset>
          <label className="block space-y-1 text-sm">
            <span className="font-semibold">Exit PIN (4–6 digits)</span>
            <input required value={form.exitPin} onChange={(e) => setForm({ ...form, exitPin: e.target.value.replace(/\D/g, "").slice(0, 6) })} inputMode="numeric" autoComplete="off" type="password" className={input} />
            <span className="block text-muted">Needed to unlock this tablet. Share it only with managers.</span>
          </label>
          <button disabled={pending} className={primary}>{pending ? "Locking…" : "Lock this tablet"}</button>
        </form>
      </section>

      <section aria-labelledby="list-h" className="space-y-2">
        <h2 id="list-h" className="text-lg font-semibold">Locked tablets ({active.length})</h2>
        {devices.length === 0 ? <p className="rounded-xl border border-line bg-surface p-4 text-sm text-muted">None yet.</p> : (
          <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
            {devices.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                <span><span className="font-semibold">{d.name}</span> <span className="text-muted">· {d.mode} · locked {d.paired} · last used {d.seen}</span></span>
                {d.revoked ? <span className="text-muted">Turned off</span> : (
                  <button disabled={pending} onClick={() => { if (confirm(`Turn off ${d.name}? It will stop working right away.`)) start(async () => { const r = await revokeDevice(d.id); setMsg(r.ok ? `${d.name} turned off.` : r.error); }); }} className={btn}>Turn off</button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      {msg && <p role="status" className="text-sm font-semibold">{msg}</p>}
    </main>
  );
}
