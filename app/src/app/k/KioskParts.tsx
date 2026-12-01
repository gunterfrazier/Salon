"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { exitKiosk } from "./actions";

type Fail = { ok: false; error: string };
type Status = { name: string; clockedIn: boolean; onBreak: boolean };
type Punch = "in" | "out" | "break_start" | "break_end";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"];
const big = "min-h-16 rounded-2xl text-2xl font-semibold disabled:opacity-60";

/** The staff clock: PIN, then clock in/out or a break. Clears itself so the next person starts fresh. */
export function ClockPad({ salon, status, punch, footer }: {
  salon: string;
  status: (pin: string) => Promise<{ ok: true; value: Status } | Fail>;
  punch: (pin: string, action: Punch) => Promise<{ ok: true; value: { name: string; message: string } } | Fail>;
  footer?: React.ReactNode;
}) {
  const [pin, setPin] = useState("");
  const [who, setWho] = useState<Status | null>(null);
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
  const [busy, start] = useTransition();

  useEffect(() => {
    if (!who && !note) return;
    const t = setTimeout(() => { setPin(""); setWho(null); setNote(null); }, who ? 30_000 : 8_000);
    return () => clearTimeout(t);
  }, [who, note]);

  const press = (k: string) => {
    if (k === "⌫") setPin((p) => p.slice(0, -1));
    else if (k && pin.length < 6) setPin((p) => p + k);
  };
  const go = () => start(async () => {
    const r = await status(pin);
    if (r.ok) { setWho(r.value); setNote(null); } else { setPin(""); setNote({ text: r.error, error: true }); }
  });
  const act = (a: Punch) => start(async () => {
    const r = await punch(pin, a);
    setWho(null);
    setPin("");
    setNote(r.ok ? { text: r.value.message, error: false } : { text: r.error, error: true });
  });

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-6 px-6 py-8 text-center">
      <header>
        <p className="text-lg text-muted">{salon}</p>
        <h1 className="font-display text-4xl">Time clock</h1>
      </header>
      {note && <p role={note.error ? "alert" : "status"} className={`text-2xl font-semibold ${note.error ? "staff-error" : ""}`}>{note.text}</p>}
      {who ? (
        <div className="w-full space-y-3">
          <p className="text-2xl">Hi {who.name.split(" ")[0]}! {who.clockedIn ? (who.onBreak ? "You're on a break." : "You're clocked in.") : "You're clocked out."}</p>
          {!who.clockedIn && <button disabled={busy} onClick={() => act("in")} className={`${big} w-full bg-accent text-on-accent`}>Clock in</button>}
          {who.clockedIn && !who.onBreak && <button disabled={busy} onClick={() => act("break_start")} className={`${big} w-full border border-line`}>Start break</button>}
          {who.onBreak && <button disabled={busy} onClick={() => act("break_end")} className={`${big} w-full bg-accent text-on-accent`}>End break</button>}
          {who.clockedIn && <button disabled={busy} onClick={() => act("out")} className={`${big} w-full ${who.onBreak ? "border border-line" : "bg-foreground text-background"}`}>Clock out</button>}
          <button onClick={() => { setWho(null); setPin(""); }} className="text-lg underline">Not you?</button>
        </div>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); if (pin.length >= 4) go(); }} className="w-full space-y-4">
          <label className="block">
            <span className="block text-xl">Enter your PIN</span>
            <output aria-live="polite" className="mt-2 block h-12 text-4xl tracking-[0.5em]">{"•".repeat(pin.length)}</output>
          </label>
          <div className="grid grid-cols-3 gap-3">
            {KEYS.map((k, i) => k ? (
              <button type="button" key={i} onClick={() => press(k)} aria-label={k === "⌫" ? "Delete" : k} className={`${big} border border-line bg-surface`}>{k}</button>
            ) : <span key={i} />)}
          </div>
          <button disabled={busy || pin.length < 4} className={`${big} w-full bg-accent text-on-accent`}>{busy ? "Checking…" : "Next"}</button>
        </form>
      )}
      {footer}
    </main>
  );
}

/** Small "Manager exit" link: asks for the exit PIN, then unlocks the tablet. */
export function ExitKiosk() {
  const [open, setOpen] = useState(false);
  const [pin, setPin] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="mt-6 text-sm text-muted underline">Manager exit</button>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await exitKiosk(pin); if (r.ok) router.replace("/app/login"); else { setErr(r.error); setPin(""); } }); }} className="mt-6 flex flex-wrap items-center justify-center gap-2">
      <label>
        <span className="sr-only">Exit PIN</span>
        <input autoFocus value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))} type="password" inputMode="numeric" placeholder="Exit PIN" className="w-32 rounded-lg border border-line bg-background px-3 py-2" />
      </label>
      <button disabled={busy || pin.length < 4} className="rounded-lg border border-line px-3 py-2 text-sm font-semibold">Unlock</button>
      <button type="button" onClick={() => { setOpen(false); setPin(""); setErr(null); }} className="text-sm underline">Cancel</button>
      {err && <p role="alert" className="w-full text-sm font-semibold">{err}</p>}
    </form>
  );
}
