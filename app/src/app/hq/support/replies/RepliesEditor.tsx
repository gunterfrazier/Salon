"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteReply, saveReply } from "../actions";

type R = { id: string; title: string; body: string };
const field = "mt-1 w-full rounded-xl border border-line bg-background px-3 py-2";

export default function RepliesEditor({ replies }: { replies: R[] }) {
  const router = useRouter();
  const [edit, setEdit] = useState<{ id: string | null; title: string; body: string } | null>(null);
  const [err, setErr] = useState("");
  const [busy, start] = useTransition();
  return (
    <div className="space-y-3">
      {edit ? (
        <div className="space-y-2 rounded-2xl border border-line bg-surface p-4">
          <label className="block text-sm">Title<input className={field} maxLength={80} value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></label>
          <label className="block text-sm">Reply<textarea className={field} rows={6} maxLength={5000} value={edit.body} onChange={(e) => setEdit({ ...edit, body: e.target.value })} /></label>
          {err && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{err}</p>}
          <div className="flex gap-2">
            <button disabled={busy} onClick={() => start(async () => { const r = await saveReply(edit.id, edit.title, edit.body); if (!r.ok) return setErr(r.error); setEdit(null); router.refresh(); })} className="rounded-full bg-foreground px-5 py-2 text-sm font-semibold text-background">Save</button>
            <button onClick={() => setEdit(null)} className="rounded-full border border-line px-4 py-2 text-sm font-semibold">Cancel</button>
          </div>
        </div>
      ) : <button onClick={() => setEdit({ id: null, title: "", body: "" })} className="rounded-full border border-line px-4 py-2 text-sm font-semibold">New saved reply</button>}
      <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
        {replies.map((r) => (
          <li key={r.id} className="space-y-1 p-3 text-sm">
            <div className="flex items-center justify-between gap-2"><span className="font-semibold">{r.title}</span><span className="flex gap-2"><button className="underline" onClick={() => setEdit(r)}>Edit</button><button className="underline" onClick={() => { if (confirm(`Delete "${r.title}"?`)) start(async () => { await deleteReply(r.id); router.refresh(); }); }}>Delete</button></span></div>
            <p className="line-clamp-2 whitespace-pre-line text-muted">{r.body}</p>
          </li>
        ))}
        {!replies.length && <li className="p-3 text-sm text-muted">None yet.</li>}
      </ul>
    </div>
  );
}
