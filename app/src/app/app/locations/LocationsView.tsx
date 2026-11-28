"use client";

import { useState, useTransition } from "react";
import { money } from "@/lib/format";
import type { LocationSummary } from "@/lib/locations/server";
import { switchBusiness } from "../switch/actions";
import { createLocation, renameGroup, setLinked } from "./actions";

const input = "w-full rounded-lg border border-line bg-background px-3 py-2.5 text-base";
const btn = "rounded-lg border border-line px-3 py-2 text-sm font-semibold hover:bg-background disabled:opacity-60";
const primary = "rounded-lg bg-foreground px-4 py-2.5 font-semibold text-background disabled:opacity-60";

export default function LocationsView({ isOwner, current, groupName, grouped, locations, linkable }: {
  isOwner: boolean;
  current: string;
  groupName: string;
  grouped: boolean;
  locations: LocationSummary[];
  linkable: { id: string; name: string; elsewhere: boolean }[];
}) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [name, setName] = useState(groupName);
  const [adding, setAdding] = useState(false);
  const [loc, setLoc] = useState({ name: "", street: "", city: "", state: "", zip: "", phone: "" });
  const run = (f: () => Promise<{ ok: boolean; error?: string; message?: string }>) => start(async () => {
    const r = await f();
    setMsg(r.ok ? (r.message ?? "Saved.") : (r.error ?? "Something went wrong."));
  });

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-4">
      <header>
        <h1 className="font-display text-3xl">Locations</h1>
        <p className="text-sm text-muted">Linked at the top, separate day to day: each location keeps its own calendar, team, clients, hours and money.</p>
      </header>

      {isOwner && (
        <section className="space-y-2">
          <label className="block space-y-1 text-sm">
            <span className="font-semibold">Name for your group of locations</span>
            <div className="flex gap-2">
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className={input} />
              <button disabled={pending} onClick={() => run(() => renameGroup(name))} className={btn}>Save</button>
            </div>
          </label>
        </section>
      )}

      <section aria-label="Your locations" className="grid gap-3 sm:grid-cols-2">
        {locations.map((l) => (
          <article key={l.id} className={`rounded-2xl border bg-surface p-4 ${l.id === current ? "border-foreground" : "border-line"}`}>
            <h2 className="font-semibold">{l.name}</h2>
            <p className="text-sm text-muted">{[l.city, l.state].filter(Boolean).join(", ") || "No address yet"}{l.status === "pending" ? " · online booking not open yet" : ""}</p>
            <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
              <div><dt className="text-muted">Today</dt><dd className="font-semibold">{l.today} appt{l.today === 1 ? "" : "s"}</dd></div>
              <div><dt className="text-muted">Last 7 days</dt><dd className="font-semibold">{money(l.weekCents)}</dd></div>
              <div><dt className="text-muted">Team</dt><dd className="font-semibold">{l.team}</dd></div>
            </dl>
            <div className="mt-3 flex flex-wrap gap-2">
              {l.id === current ? (
                <span className="text-sm font-semibold">You&apos;re here</span>
              ) : (
                <button disabled={pending} onClick={() => start(async () => { const r = await switchBusiness(l.id); setMsg(r.error); })} className={btn}>Switch to it</button>
              )}
              {isOwner && grouped && l.id !== current && (
                <button disabled={pending} onClick={() => run(() => setLinked(l.id, false))} className="text-sm underline">Unlink</button>
              )}
            </div>
          </article>
        ))}
      </section>

      {isOwner && linkable.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Other salons you own</h2>
          <ul className="space-y-2">
            {linkable.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-sm">
                <span>{l.name}{l.elsewhere ? <span className="text-muted"> · in another group</span> : null}</span>
                <button disabled={pending} onClick={() => run(() => setLinked(l.id, true))} className={btn}>Link here</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {isOwner && (
        <section className="space-y-3 rounded-2xl border border-line bg-surface p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">Add a location</h2>
            {!adding && <button onClick={() => setAdding(true)} className={btn}>Add</button>}
          </div>
          <p className="text-sm text-muted">Starts with this salon&apos;s service menu, hours, policies and settings, with you as owner. Its calendar, team and clients start empty; change anything after.</p>
          {adding && (
            <form onSubmit={(e) => { e.preventDefault(); run(() => createLocation(loc)); }} className="space-y-2">
              <input required value={loc.name} onChange={(e) => setLoc({ ...loc, name: e.target.value })} placeholder="Location name, e.g. Intensity Salon – Hoover" aria-label="Location name" className={input} />
              <input value={loc.street} onChange={(e) => setLoc({ ...loc, street: e.target.value })} placeholder="Street" aria-label="Street" autoComplete="address-line1" className={input} />
              <div className="grid grid-cols-[1fr_5rem_7rem] gap-2">
                <input value={loc.city} onChange={(e) => setLoc({ ...loc, city: e.target.value })} placeholder="City" aria-label="City" className={input} />
                <input value={loc.state} onChange={(e) => setLoc({ ...loc, state: e.target.value })} placeholder="State" aria-label="State" maxLength={2} className={input} />
                <input value={loc.zip} onChange={(e) => setLoc({ ...loc, zip: e.target.value })} placeholder="ZIP" aria-label="ZIP" inputMode="numeric" className={input} />
              </div>
              <input value={loc.phone} onChange={(e) => setLoc({ ...loc, phone: e.target.value })} placeholder="Phone" aria-label="Phone" type="tel" className={input} />
              <button disabled={pending} className={primary}>{pending ? "Adding…" : "Add location"}</button>
            </form>
          )}
        </section>
      )}

      {msg && <p role="status" className="text-sm font-semibold">{msg}</p>}
    </main>
  );
}
