"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { WEEKDAYS } from "@/lib/hairvana/delivery";
import { saveRoute, setSalonRoute } from "../actions";

type Route = { id?: string; name: string; weekdays: number[]; driverId: string | null; cutoff: string; active: boolean };
type Salon = { id: string; name: string; place: string; routeId: string | null; stop: number };
const field = "rounded-xl border border-line bg-background px-3 py-2";

export default function RoutesEditor({ routes, drivers, salons, canEdit }: { routes: Route[]; drivers: { id: string; name: string }[]; salons: Salon[]; canEdit: boolean }) {
  const router = useRouter();
  const [edit, setEdit] = useState<Route | null>(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [busy, start] = useTransition();
  const save = () => edit && start(async () => { setErr(""); const r = await saveRoute(edit); if (!r.ok) return setErr(r.error); setEdit(null); router.refresh(); });
  const assign = (s: Salon, routeId: string | null, stop: number) => start(async () => { const r = await setSalonRoute(s.id, routeId, stop); if (!r.ok) setErr(r.error); router.refresh(); });
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = salons.filter((s) => s.routeId || (words.length && words.every((w) => `${s.name} ${s.place}`.toLowerCase().includes(w)))).slice(0, 60);
  return (
    <div className="space-y-5 text-sm">
      <section className="rounded-2xl border border-line bg-surface p-4">
        <div className="flex items-center justify-between"><h2 className="font-semibold">Routes</h2>{canEdit && <button onClick={() => setEdit({ name: "", weekdays: [2, 4], driverId: null, cutoff: "12:00", active: true })} className="rounded-full border border-line px-3 py-1.5 font-semibold">New route</button>}</div>
        {!routes.length && <p className="mt-2 text-muted">No routes yet. A route is a set of salons one driver visits on the same days.</p>}
        <ul className="mt-2 divide-y divide-line">{routes.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-2 py-2">
            <span className="flex-1"><strong>{r.name}</strong>{!r.active && " (paused)"}<span className="block text-xs text-muted">{r.weekdays.map((d) => WEEKDAYS[d]).join(", ")} · order by {r.cutoff} · {drivers.find((d) => d.id === r.driverId)?.name ?? "no driver"} · {salons.filter((s) => s.routeId === r.id).length} salons</span></span>
            {canEdit && <button onClick={() => setEdit(r)} className="font-semibold underline">Edit</button>}
          </li>
        ))}</ul>
        {edit && (
          <div className="mt-3 grid gap-2 rounded-xl border border-line p-3 sm:grid-cols-2">
            <label>Name<input className={`${field} mt-1 w-full`} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="e.g. Carroll County" /></label>
            <label>Driver<select className={`${field} mt-1 w-full`} value={edit.driverId ?? ""} onChange={(e) => setEdit({ ...edit, driverId: e.target.value || null })}><option value="">No one yet</option>{drivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
            <fieldset className="sm:col-span-2"><legend>Runs on</legend><div className="mt-1 flex flex-wrap gap-1">{WEEKDAYS.map((w, d) => <label key={w} className={`cursor-pointer rounded-full border px-3 py-1 ${edit.weekdays.includes(d) ? "border-foreground bg-foreground text-background" : "border-line"}`}><input type="checkbox" className="sr-only" checked={edit.weekdays.includes(d)} onChange={() => setEdit({ ...edit, weekdays: edit.weekdays.includes(d) ? edit.weekdays.filter((x) => x !== d) : [...edit.weekdays, d] })} />{w}</label>)}</div></fieldset>
            <label>Same-day order cut-off<input type="time" className={`${field} mt-1 w-full`} value={edit.cutoff} onChange={(e) => setEdit({ ...edit, cutoff: e.target.value })} /></label>
            <label className="flex items-center gap-2 pt-6"><input type="checkbox" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} />Running</label>
            {err && <p role="alert" className="text-red-700 sm:col-span-2 dark:text-red-300">{err}</p>}
            <div className="flex gap-2 sm:col-span-2"><button disabled={busy} onClick={save} className="rounded-full bg-foreground px-4 py-2 font-semibold text-background disabled:opacity-50">Save route</button><button onClick={() => setEdit(null)} className="rounded-full border border-line px-4 py-2 font-semibold">Cancel</button></div>
          </div>
        )}
      </section>
      {routes.length > 0 && (
        <section className="rounded-2xl border border-line bg-surface p-4">
          <h2 className="font-semibold">Salons on routes</h2>
          <p className="text-xs text-muted">Stop number is optional: numbered stops go first in that order, the rest are sorted nearest-next.</p>
          <input className={`${field} mt-2 w-full`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a salon to add…" aria-label="Find a salon" />
          <ul className="mt-2 divide-y divide-line">{shown.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-2 py-2">
              <span className="min-w-0 flex-1">{s.name}<span className="block text-xs text-muted">{s.place}</span></span>
              <select aria-label={`Route for ${s.name}`} disabled={!canEdit || busy} className={field} value={s.routeId ?? ""} onChange={(e) => assign(s, e.target.value || null, s.stop)}><option value="">No route</option>{routes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
              {s.routeId && <input aria-label={`Stop number for ${s.name}`} type="number" min={0} max={99} disabled={!canEdit || busy} defaultValue={s.stop || ""} placeholder="Stop" onBlur={(e) => Number(e.target.value || 0) !== s.stop && assign(s, s.routeId, Number(e.target.value || 0))} className={`${field} w-20`} />}
            </li>
          ))}</ul>
        </section>
      )}
    </div>
  );
}
