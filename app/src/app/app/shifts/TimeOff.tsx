"use client";

import { useState, useTransition } from "react";
import { decideStaffTimeOff, requestStaffTimeOff } from "./actions";

export type TimeOffRow = {
  id: string; name: string; first: string; last: string; status: string; reason: string | null; affected: number;
};

const button = "min-h-10 rounded-lg border border-line px-3 text-sm hover:bg-background disabled:opacity-50";
const field = "min-h-10 rounded-lg border border-muted bg-background px-2 text-sm";

export default function TimeOff({ rows, manage, today }: { rows: TimeOffRow[]; manage: boolean; today: string }) {
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  return (
    <details className="space-y-2 rounded-xl border border-line bg-surface p-3">
      <summary className="cursor-pointer font-semibold">Time off</summary>
      <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        start(async () => {
          const result = await requestStaffTimeOff(String(form.get("first")), String(form.get("last")), String(form.get("reason")));
          setMessage(result.ok ? result.message ?? "Submitted." : result.error);
        });
      }}>
        <label className="grid gap-1 text-sm">First day<input name="first" type="date" className={field} required defaultValue={today} /></label>
        <label className="grid gap-1 text-sm">Last day<input name="last" type="date" className={field} required defaultValue={today} /></label>
        <label className="grid gap-1 text-sm">Reason (optional)<input name="reason" className={field} maxLength={240} /></label>
        <button className={button} disabled={pending}>Request time off</button>
      </form>
      {message && <p role="status" className="text-sm">{message}</p>}
      <ul className="divide-y divide-line">
        {rows.map((row) => (
          <li key={row.id} className="space-y-1 py-2 text-sm">
            <p><strong>{row.name}</strong> · {row.first}–{row.last} · <span className="capitalize">{row.status}</span></p>
            {row.reason && <p className="break-words text-muted">{row.reason}</p>}
            {row.affected > 0 && <p>{row.affected} overlapping shift{row.affected === 1 ? "" : "s"}. {row.status === "approved" ? "Review the flagged shifts below." : "Review coverage before approval."}</p>}
            <div className="flex flex-wrap gap-2">
              {(row.status === "pending" ? (manage ? ["approved", "declined", "cancelled"] : ["cancelled"]) : row.status === "approved" && manage ? ["cancelled"] : []).map((decision) => (
                <button key={decision} type="button" disabled={pending} className={button} onClick={() => start(async () => {
                  const result = await decideStaffTimeOff(row.id, decision as "approved" | "declined" | "cancelled");
                  setMessage(result.ok ? result.message ?? "Updated." : result.error);
                })}>{decision === "approved" ? "Approve" : decision === "declined" ? "Decline" : "Cancel request"}</button>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </details>
  );
}
