"use client";

import { useActionState } from "react";
import { setMyClockPin, type PinState } from "./actions";

const input = "w-full rounded-lg border border-line bg-background px-3 py-2.5 text-base";

/** The PIN you type on the salon's time clock tablet. */
export default function ClockPinForm({ salon, hasPin }: { salon: string; hasPin: boolean }) {
  const [state, action, pending] = useActionState<PinState, FormData>(setMyClockPin, { status: "idle" });
  const set = state.status === "saved" || (hasPin && state.status !== "cleared");
  return (
    <form action={action} className="space-y-2">
      <h2 className="font-semibold">Time clock PIN</h2>
      <p className="text-sm text-muted">Type it on the time clock tablet at {salon} to clock in and out. {set ? "You have one set." : "You don't have one yet."}</p>
      <div className="grid grid-cols-2 gap-2">
        <input name="pin" type="password" inputMode="numeric" autoComplete="off" maxLength={6} placeholder="New PIN" aria-label="New PIN" className={input} />
        <input name="confirm" type="password" inputMode="numeric" autoComplete="off" maxLength={6} placeholder="Again" aria-label="Type the PIN again" className={input} />
      </div>
      {state.status === "error" && <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-300">{state.message}</p>}
      {state.status === "saved" && <p role="status" className="text-sm font-semibold">PIN saved.</p>}
      {state.status === "cleared" && <p role="status" className="text-sm font-semibold">PIN removed.</p>}
      <div className="flex flex-wrap gap-2">
        <button disabled={pending} className="rounded-lg bg-foreground px-4 py-2.5 font-semibold text-background disabled:opacity-60">{pending ? "Saving…" : "Save PIN"}</button>
        {set && <button name="clear" value="1" disabled={pending} className="rounded-lg border border-line px-4 py-2.5 text-sm">Remove PIN</button>}
      </div>
    </form>
  );
}
