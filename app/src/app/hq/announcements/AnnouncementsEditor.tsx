"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { endAnnouncement, saveAnnouncement } from "./actions";

type A = { id: string; title: string; body: string; level: string; businessIds: string[]; startsAt: string; endsAt: string | null };
const field = "mt-1 w-full rounded-xl border border-line bg-background px-3 py-2";
const local = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date(iso).getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : "");
const BLANK = { id: null as string | null, title: "", body: "", level: "info", businessIds: [] as string[], startsAt: "", endsAt: "" };

export default function AnnouncementsEditor({ items, salons }: { items: A[]; salons: { id: string; name: string }[] }) {
  const router = useRouter();
  const [v, setV] = useState<typeof BLANK | null>(null);
  const [err, setErr] = useState("");
  const [busy, start] = useTransition();
  const [now] = useState(() => Date.now());
  const live = (a: A) => new Date(a.startsAt).getTime() <= now && (!a.endsAt || new Date(a.endsAt).getTime() > now);
  return (
    <div className="space-y-4">
      {v ? (
        <div className="space-y-3 rounded-2xl border border-line bg-surface p-4">
          <label className="block text-sm">Title<input className={field} maxLength={120} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} placeholder="e.g. Holiday shipping: order by Dec 18" /></label>
          <label className="block text-sm">Details (optional)<textarea className={field} rows={3} maxLength={2000} value={v.body} onChange={(e) => setV({ ...v, body: e.target.value })} /></label>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-sm">Look<select className={field} value={v.level} onChange={(e) => setV({ ...v, level: e.target.value })}><option value="info">Notice</option><option value="warning">Warning (amber)</option></select></label>
            <label className="text-sm">Starts<input type="datetime-local" className={field} value={v.startsAt} onChange={(e) => setV({ ...v, startsAt: e.target.value })} /></label>
            <label className="text-sm">Ends (optional)<input type="datetime-local" className={field} value={v.endsAt} onChange={(e) => setV({ ...v, endsAt: e.target.value })} /></label>
          </div>
          <fieldset className="text-sm">
            <legend>Who sees it</legend>
            <label className="mt-1 flex items-center gap-2"><input type="radio" checked={!v.businessIds.length} onChange={() => setV({ ...v, businessIds: [] })} />Every salon</label>
            <label className="flex items-center gap-2"><input type="radio" checked={v.businessIds.length > 0} onChange={() => setV({ ...v, businessIds: salons.slice(0, 1).map((s) => s.id) })} />Only these salons</label>
            {v.businessIds.length > 0 && <div className="mt-2 max-h-48 space-y-1 overflow-y-auto rounded-xl bg-background p-2">{salons.map((s) => <label key={s.id} className="flex items-center gap-2"><input type="checkbox" checked={v.businessIds.includes(s.id)} onChange={(e) => setV({ ...v, businessIds: e.target.checked ? [...v.businessIds, s.id] : v.businessIds.filter((x) => x !== s.id) })} />{s.name}</label>)}</div>}
          </fieldset>
          {err && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{err}</p>}
          <div className="flex gap-2">
            <button disabled={busy} onClick={() => start(async () => { const r = await saveAnnouncement({ ...v, startsAt: v.startsAt ? new Date(v.startsAt).toISOString() : "", endsAt: v.endsAt ? new Date(v.endsAt).toISOString() : "" }); if (!r.ok) return setErr(r.error); setV(null); router.refresh(); })} className="rounded-full bg-foreground px-5 py-2 text-sm font-semibold text-background">Save</button>
            <button onClick={() => setV(null)} className="rounded-full border border-line px-4 py-2 text-sm font-semibold">Cancel</button>
          </div>
        </div>
      ) : <button onClick={() => setV(BLANK)} className="rounded-full border border-line px-4 py-2 text-sm font-semibold">New announcement</button>}
      <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
        {items.map((a) => (
          <li key={a.id} className="flex flex-wrap items-start justify-between gap-2 p-3 text-sm">
            <span className="min-w-0 flex-1"><span className="font-semibold">{a.title}</span> <span className={`ml-1 rounded-full px-2 py-0.5 text-xs ${live(a) ? "bg-emerald-600/15 font-semibold" : "bg-background text-muted"}`}>{live(a) ? "Showing" : new Date(a.startsAt).getTime() > now ? "Scheduled" : "Ended"}</span><span className="block text-xs text-muted">{a.businessIds.length ? `${a.businessIds.length} salon${a.businessIds.length > 1 ? "s" : ""}` : "Every salon"} · {new Date(a.startsAt).toLocaleString()}{a.endsAt ? ` to ${new Date(a.endsAt).toLocaleString()}` : ""}</span></span>
            <span className="flex gap-3"><button className="underline" onClick={() => setV({ id: a.id, title: a.title, body: a.body, level: a.level, businessIds: a.businessIds, startsAt: local(a.startsAt), endsAt: local(a.endsAt) })}>Edit</button>{live(a) && <button className="underline" onClick={() => start(async () => { await endAnnouncement(a.id); router.refresh(); })}>End now</button>}</span>
          </li>
        ))}
        {!items.length && <li className="p-3 text-sm text-muted">None yet.</li>}
      </ul>
    </div>
  );
}
