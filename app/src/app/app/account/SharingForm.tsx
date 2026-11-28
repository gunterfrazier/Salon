"use client";

import { useActionState, useState } from "react";
import type { ShareLevel, Sharing } from "@/lib/staff/sharing";
import { setMySharing, type SharingState } from "./actions";

const select = "w-full rounded-lg border border-line bg-background px-3 py-2.5 text-base";
const SEE: { key: ShareLevel; label: string }[] = [
  { key: "team", label: "Anyone at the salon who sees everyone's calendar" },
  { key: "desk", label: "Only the front desk, managers and the owner" },
  { key: "me", label: "Only me" },
];
const BOOK: { key: ShareLevel; label: string }[] = [
  { key: "team", label: "Anyone at the salon who books for others" },
  { key: "desk", label: "Only the front desk, managers and the owner" },
  { key: "me", label: "Only me" },
];
const rank: Record<ShareLevel, number> = { team: 2, desk: 1, me: 0 };

/** Booth renters: who sees and books your appointments, and online booking. */
export default function SharingForm({ initial, salon }: { initial: Sharing; salon: string }) {
  const [state, action, pending] = useActionState<SharingState, FormData>(setMySharing, { status: "idle" });
  const [see, setSee] = useState<ShareLevel>(initial.see);
  return (
    <form action={action} className="space-y-3">
      <div>
        <h2 className="font-semibold">Your calendar at {salon}</h2>
        <p className="text-sm text-muted">You rent your booth, so you decide who sees and books your appointments.</p>
      </div>
      <label className="block space-y-1 text-sm">
        <span className="font-semibold">Who sees your appointments</span>
        <select name="see" value={see} onChange={(e) => setSee(e.target.value as ShareLevel)} className={select}>
          {SEE.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
        </select>
      </label>
      <label className="block space-y-1 text-sm">
        <span className="font-semibold">Who can book, move or check out your appointments</span>
        <select name="book" defaultValue={initial.book} key={see} className={select}>
          {BOOK.filter((o) => rank[o.key] <= rank[see]).map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
        </select>
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="online" defaultChecked={initial.online} className="h-5 w-5" />
        Clients can book me on the salon&apos;s booking page
      </label>
      {see === "me" && <p className="text-sm text-muted">The salon&apos;s calendar, Today and waiting-room screens won&apos;t show you. Your own clients&apos; links still work.</p>}
      {state.status === "error" && <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-300">{state.message}</p>}
      {state.status === "saved" && <p role="status" className="text-sm font-semibold">Saved.</p>}
      <button disabled={pending} className="rounded-lg bg-foreground px-4 py-2.5 font-semibold text-background disabled:opacity-60">{pending ? "Saving…" : "Save"}</button>
    </form>
  );
}
