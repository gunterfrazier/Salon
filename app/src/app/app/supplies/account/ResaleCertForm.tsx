"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { uploadResaleCert } from "../actions";

export default function ResaleCertForm() {
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  return (
    <form className="flex flex-wrap items-end gap-2 text-sm" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); start(async () => { const r = await uploadResaleCert(f); setMsg(r.ok ? { ok: true, text: "Uploaded. We'll review it within a business day." } : { ok: false, text: r.error }); if (r.ok) router.refresh(); }); }}>
      <label>State<input name="state" maxLength={2} required placeholder="AL" className="mt-1 block w-16 rounded-xl border border-line bg-background px-3 py-2 uppercase" /></label>
      <label>Certificate number (optional)<input name="number" maxLength={60} className="mt-1 block rounded-xl border border-line bg-background px-3 py-2" /></label>
      <label className="cursor-pointer rounded-full border border-line px-4 py-2 font-semibold">Choose file<input name="file" type="file" required accept="application/pdf,image/jpeg,image/png" className="sr-only" /></label>
      <button disabled={busy} className="rounded-full bg-foreground px-4 py-2 font-semibold text-background disabled:opacity-50">{busy ? "Uploading…" : "Upload"}</button>
      {msg && <p role={msg.ok ? "status" : "alert"} className={`w-full ${msg.ok ? "" : "text-red-700 dark:text-red-300"}`}>{msg.text}</p>}
    </form>
  );
}
