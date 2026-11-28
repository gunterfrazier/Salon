"use client";

import { useActionState } from "react";
import { setMyName, type NameState } from "./actions";

const input = "w-full rounded-lg border border-line bg-background px-3 py-2.5 text-base";

/** Your display name: shown on calendars, the booking page and messages to clients. */
export default function NameForm({ name, needed, autoFocus = false }: { name: string; needed: boolean; autoFocus?: boolean }) {
  const [state, action, pending] = useActionState<NameState, FormData>(setMyName, { status: "idle" });
  return (
    <form action={action} className="space-y-2" id="name">
      <h2 className="font-semibold">Your name</h2>
      <p className="text-sm text-muted">
        {needed && state.status !== "saved"
          ? "Right now you show up by your email. Add the name clients and coworkers know you by."
          : "Shown on the calendar, your booking page and messages to clients, at every salon you work at."}
      </p>
      <input name="name" defaultValue={needed ? "" : name} placeholder="e.g. Karissa Frazier" aria-label="Your name" autoComplete="name" maxLength={60} className={input} autoFocus={autoFocus} />
      {state.status === "error" && <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-300">{state.message}</p>}
      {state.status === "saved" && <p role="status" className="text-sm font-semibold">Saved. You now show as {state.name}.</p>}
      <button disabled={pending} className="rounded-lg bg-foreground px-4 py-2.5 font-semibold text-background disabled:opacity-60">{pending ? "Saving…" : "Save name"}</button>
    </form>
  );
}
