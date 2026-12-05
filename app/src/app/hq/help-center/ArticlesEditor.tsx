"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveArticle } from "./actions";

type Art = { id: string; slug: string; title: string; summary: string; body: string; topic: string; published: boolean; views: number; updated_at: string };
const field = "mt-1 w-full rounded-xl border border-line bg-background px-3 py-2";

export default function ArticlesEditor({ articles, topics }: { articles: Art[]; topics: { key: string; label: string }[] }) {
  const router = useRouter();
  const [v, setV] = useState<(Omit<Art, "id" | "views" | "updated_at"> & { id: string | null }) | null>(null);
  const [err, setErr] = useState("");
  const [busy, start] = useTransition();
  return (
    <div className="space-y-4">
      {v ? (
        <div className="space-y-3 rounded-2xl border border-line bg-surface p-4">
          <label className="block text-sm">Title<input className={field} maxLength={140} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} placeholder="How to set up a receipt printer" /></label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">Topic<select className={field} value={v.topic} onChange={(e) => setV({ ...v, topic: e.target.value })}>{topics.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</select></label>
            <label className="text-sm">Web address (optional)<input className={field} maxLength={80} value={v.slug} onChange={(e) => setV({ ...v, slug: e.target.value })} placeholder="made from the title" /></label>
          </div>
          <label className="block text-sm">One-line summary<input className={field} maxLength={300} value={v.summary} onChange={(e) => setV({ ...v, summary: e.target.value })} /></label>
          <label className="block text-sm">Article<textarea className={field} rows={14} maxLength={30000} value={v.body} onChange={(e) => setV({ ...v, body: e.target.value })} placeholder={"Steps, one per line:\n1. Open Settings → Printing\n2. …"} /></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.published} onChange={(e) => setV({ ...v, published: e.target.checked })} />Published (salons can find it)</label>
          {err && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{err}</p>}
          <div className="flex gap-2">
            <button disabled={busy} onClick={() => start(async () => { const r = await saveArticle(v.id, v); if (!r.ok) return setErr(r.error); setV(null); router.refresh(); })} className="rounded-full bg-foreground px-5 py-2 text-sm font-semibold text-background">Save</button>
            <button onClick={() => setV(null)} className="rounded-full border border-line px-4 py-2 text-sm font-semibold">Cancel</button>
          </div>
        </div>
      ) : <button onClick={() => setV({ id: null, slug: "", title: "", summary: "", body: "", topic: "other", published: false })} className="rounded-full border border-line px-4 py-2 text-sm font-semibold">New article</button>}
      <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
        {articles.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
            <span className="min-w-0 flex-1"><span className="font-semibold">{a.title}</span>{!a.published && <span className="ml-2 rounded-full bg-background px-2 py-0.5 text-xs text-muted">Draft</span>}<span className="block text-xs text-muted">{topics.find((t) => t.key === a.topic)?.label} · {a.views} views · /{a.slug}</span></span>
            <button className="underline" onClick={() => setV({ id: a.id, slug: a.slug, title: a.title, summary: a.summary, body: a.body, topic: a.topic, published: a.published })}>Edit</button>
          </li>
        ))}
        {!articles.length && <li className="p-3 text-sm text-muted">No articles yet.</li>}
      </ul>
    </div>
  );
}
