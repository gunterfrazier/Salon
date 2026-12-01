"use client";

import { useState, useTransition } from "react";
import { money } from "@/lib/format";
import type { LocationSummary } from "@/lib/locations/server";
import { ENTITY_TYPES, type EntityType } from "@/lib/legal/rules";
import { switchBusiness } from "../switch/actions";
import { assignEntity, createEntity, createLocation, renameGroup, setLinked, updateEntity } from "./actions";

const input = "w-full rounded-lg border border-line bg-background px-3 py-2.5 text-base";
const btn = "rounded-lg border border-line px-3 py-2 text-sm font-semibold hover:bg-background disabled:opacity-60";
const primary = "rounded-lg bg-foreground px-4 py-2.5 font-semibold text-background disabled:opacity-60";

export default function LocationsView({ isOwner, current, groupName, grouped, locations, linkable, entities, assigned }: {
  isOwner: boolean;
  current: string;
  groupName: string;
  grouped: boolean;
  locations: LocationSummary[];
  linkable: { id: string; name: string; elsewhere: boolean }[];
  entities: { id: string; name: string; entity_type: EntityType; state: string | null }[];
  assigned: Record<string, string | null>;
}) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [name, setName] = useState(groupName);
  const [adding, setAdding] = useState(false);
  const [loc, setLoc] = useState({ name: "", street: "", city: "", state: "", zip: "", phone: "" });
  const [entity, setEntity] = useState({ name: "", type: "llc", state: "" });
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState({ name: "", type: "llc", state: "" });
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

      {isOwner && (
        <section aria-labelledby="entities-h" className="space-y-3 rounded-2xl border border-line bg-surface p-4">
          <h2 id="entities-h" className="text-lg font-semibold">Business entities</h2>
          <p className="text-sm text-muted">The legal business that owns each location&apos;s sales, payouts and accounting exports (for example an LLC). Locations can share one or each have their own.</p>
          {entities.length > 0 && (
            <ul className="space-y-2">
              {entities.map((e) => (
                <li key={e.id} className="rounded-xl border border-line px-3 py-2 text-sm">
                  {editing === e.id ? (
                    <form onSubmit={(ev) => { ev.preventDefault(); run(async () => { const r = await updateEntity(e.id, draft); if (r.ok) setEditing(null); return r; }); }} className="grid gap-2 sm:grid-cols-[1fr_10rem_5rem_auto]">
                      <input required value={draft.name} onChange={(ev) => setDraft({ ...draft, name: ev.target.value })} aria-label="Legal name" maxLength={120} className={input} />
                      <select value={draft.type} onChange={(ev) => setDraft({ ...draft, type: ev.target.value })} aria-label="Business type" className={input}>
                        {Object.entries(ENTITY_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                      <input value={draft.state} onChange={(ev) => setDraft({ ...draft, state: ev.target.value })} aria-label="State" maxLength={2} placeholder="AL" className={input} />
                      <button disabled={pending} className={btn}>Save</button>
                    </form>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <span><span className="font-semibold">{e.name}</span> <span className="text-muted">· {ENTITY_TYPES[e.entity_type]}{e.state ? ` · ${e.state}` : ""}</span></span>
                      <button onClick={() => { setEditing(e.id); setDraft({ name: e.name, type: e.entity_type, state: e.state ?? "" }); }} className="text-sm underline">Edit</button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          <form onSubmit={(ev) => { ev.preventDefault(); run(async () => { const r = await createEntity(entity); if (r.ok) setEntity({ name: "", type: "llc", state: "" }); return r; }); }} className="grid gap-2 sm:grid-cols-[1fr_10rem_5rem_auto]">
            <input required value={entity.name} onChange={(e) => setEntity({ ...entity, name: e.target.value })} placeholder="Legal name, e.g. Chairvana LLC" aria-label="New entity legal name" maxLength={120} className={input} />
            <select value={entity.type} onChange={(e) => setEntity({ ...entity, type: e.target.value })} aria-label="New entity business type" className={input}>
              {Object.entries(ENTITY_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <input value={entity.state} onChange={(e) => setEntity({ ...entity, state: e.target.value })} placeholder="AL" aria-label="New entity state" maxLength={2} className={input} />
            <button disabled={pending} className={btn}>Add</button>
          </form>
          {entities.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold">Which entity owns each location</h3>
              {locations.filter((l) => l.id in assigned).map((l) => (
                <label key={l.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>{l.name}</span>
                  <select value={assigned[l.id] ?? ""} disabled={pending} onChange={(e) => run(() => assignEntity(l.id, e.target.value || null))} className="rounded-lg border border-line bg-background px-3 py-2">
                    <option value="">Not set</option>
                    {entities.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                  </select>
                </label>
              ))}
            </div>
          )}
        </section>
      )}

      {msg && <p role="status" className="text-sm font-semibold">{msg}</p>}
    </main>
  );
}
