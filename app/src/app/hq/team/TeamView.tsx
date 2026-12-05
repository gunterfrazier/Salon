"use client";

import { useState, useTransition } from "react";
import type { HQ_ROLES } from "@/lib/hq/roles";
import { inviteEmployee, resetTwoStep, sendEmployeeLink, setEmployeeActive, updateEmployee } from "./actions";

type Person = { id: string; email: string; name: string; roles: string[]; active: boolean; joined: boolean; twoStep: boolean; lastSeen: string | null };
type Roles = typeof HQ_ROLES;
const field = "mt-1 w-full rounded-xl border border-line bg-background px-3 py-2";
const btn = "rounded-full border border-line px-3 py-1.5 text-sm font-semibold disabled:opacity-50";
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "never");

function RolePicker({ roles, value, onChange }: { roles: Roles; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="grid gap-1.5 sm:grid-cols-2">
      {roles.map((r) => (
        <label key={r.key} className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={value.includes(r.key)} onChange={(e) => onChange(e.target.checked ? [...value, r.key] : value.filter((x) => x !== r.key))} />
          <span><strong>{r.label}</strong><span className="block text-xs text-muted">{r.can}</span></span>
        </label>
      ))}
    </div>
  );
}

export default function TeamView({ me, people, roles }: { me: string; people: Person[]; roles: Roles }) {
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string; link?: string } | null>(null);
  const [inv, setInv] = useState({ email: "", name: "", roles: ["support"] as string[] });
  const [edit, setEdit] = useState<{ id: string; name: string; roles: string[] } | null>(null);
  const run = (fn: () => Promise<{ ok: boolean; error?: string; link?: string; note?: string }>, okText: string) => start(async () => {
    const r = await fn();
    setMsg(r.ok ? { ok: true, text: r.note ?? okText, link: r.link } : { ok: false, text: r.error ?? "Something went wrong." });
    if (r.ok) setEdit(null);
  });
  return (
    <div className="space-y-5">
      {msg && (
        <div role={msg.ok ? "status" : "alert"} className="space-y-1 rounded-xl border border-line bg-surface p-3 text-sm">
          <p>{msg.text}</p>
          {msg.link && <p className="break-all text-xs text-muted">Setup link: <span className="font-mono text-foreground">{msg.link}</span> <button className="ml-1 underline" onClick={() => navigator.clipboard?.writeText(msg.link!)}>Copy</button></p>}
        </div>
      )}

      <form className="space-y-3 rounded-2xl border border-line bg-surface p-4" onSubmit={(e) => { e.preventDefault(); run(() => inviteEmployee(inv), `Invitation sent to ${inv.email}.`); setInv({ email: "", name: "", roles: ["support"] }); }}>
        <h2 className="font-semibold">Invite an employee</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">Work email<input type="email" required className={field} value={inv.email} onChange={(e) => setInv({ ...inv, email: e.target.value })} /></label>
          <label className="text-sm">Name<input className={field} maxLength={80} value={inv.name} onChange={(e) => setInv({ ...inv, name: e.target.value })} /></label>
        </div>
        <fieldset><legend className="mb-1 text-sm font-semibold">Roles</legend><RolePicker roles={roles} value={inv.roles} onChange={(v) => setInv({ ...inv, roles: v })} /></fieldset>
        <button disabled={busy || !inv.roles.length} className="rounded-full bg-foreground px-5 py-2 text-sm font-semibold text-background disabled:opacity-50">Send invitation</button>
      </form>

      <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
        {people.map((p) => (
          <li key={p.id} className={`space-y-2 p-3 ${p.active ? "" : "opacity-60"}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                <span className="font-semibold">{p.name || p.email}</span>{p.id === me && <span className="ml-1 text-xs text-muted">(you)</span>}
                <span className="block text-xs text-muted">{p.email} · {p.roles.map((r) => roles.find((x) => x.key === r)?.label ?? r).join(", ")} · {!p.active ? "turned off" : !p.joined ? "invited, hasn't signed in" : `${p.twoStep ? "two-step on" : "two-step not set up"} · last active ${when(p.lastSeen)}`}</span>
              </span>
              <span className="flex flex-wrap gap-2">
                {p.active && <button className={btn} disabled={busy} onClick={() => setEdit(edit?.id === p.id ? null : { id: p.id, name: p.name, roles: p.roles })}>Roles</button>}
                {p.active && <button className={btn} disabled={busy} onClick={() => run(() => sendEmployeeLink(p.id), `A new link was emailed to ${p.email}.`)}>{p.joined ? "Reset password" : "Resend invite"}</button>}
                {p.active && p.twoStep && <button className={btn} disabled={busy} onClick={() => { if (confirm(`Reset two-step sign-in for ${p.name || p.email}? Use this when they lose their phone.`)) run(() => resetTwoStep(p.id), "Done."); }}>Reset two-step</button>}
                {p.id !== me && <button className={btn} disabled={busy} onClick={() => { if (p.active && !confirm(`Turn off ${p.name || p.email}? Their access ends right away.`)) return; run(() => setEmployeeActive(p.id, !p.active), p.active ? "Turned off." : "Turned back on."); }}>{p.active ? "Turn off" : "Turn on"}</button>}
              </span>
            </div>
            {edit?.id === p.id && (
              <div className="space-y-3 rounded-xl bg-background p-3">
                <label className="block text-sm">Name<input className={field} value={edit.name} maxLength={80} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></label>
                <RolePicker roles={roles} value={edit.roles} onChange={(v) => setEdit({ ...edit, roles: v })} />
                <button disabled={busy || !edit.roles.length} className="rounded-full bg-foreground px-4 py-2 text-sm font-semibold text-background disabled:opacity-50" onClick={() => run(() => updateEmployee(p.id, edit), "Saved.")}>Save</button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
