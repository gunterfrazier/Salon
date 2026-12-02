"use client";

import { useEffect, useState } from "react";
import { MAX_REMINDER_MINUTES, readReminder, reminderMinutes, REMINDER_ACTIONS, secondsUntil, type ReminderAction, type ServiceReminder } from "@/lib/calendar/service-reminder";

const recheckMinutes = [2, 4, 6];

export default function ProcessingTimer({ appointmentId }: { appointmentId: string }) {
  const key = `chairvana.processing.${appointmentId}`;
  const [minutes, setMinutes] = useState("");
  const [action, setAction] = useState<ReminderAction>("check");
  const [ready, setReady] = useState(false);
  const [reminder, setReminder] = useState<ServiceReminder | null>(null);
  const [remaining, setRemaining] = useState(0);
  const [storageFailed, setStorageFailed] = useState(false);

  useEffect(() => {
    function load() {
      try {
        const saved = readReminder(localStorage.getItem(key));
        setReminder(saved);
        setRemaining(saved ? secondsUntil(saved.deadline, Date.now()) : 0);
      } catch {
        setStorageFailed(true);
      } finally {
        setReady(true);
      }
    }

    function sync(event: StorageEvent) {
      if (event.storageArea === localStorage && (event.key === key || event.key === null)) load();
    }

    const initial = window.setTimeout(load, 0);
    window.addEventListener("storage", sync);
    return () => {
      window.clearTimeout(initial);
      window.removeEventListener("storage", sync);
    };
  }, [key]);

  const deadline = reminder?.deadline;
  useEffect(() => {
    if (!deadline) return;
    const tick = () => {
      const seconds = secondsUntil(deadline, Date.now());
      setRemaining(seconds);
      if (seconds === 0) window.clearInterval(interval);
    };
    const interval = window.setInterval(tick, 250);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [deadline]);

  function change(next: ServiceReminder | null, seconds = 0) {
    setReminder(next);
    setRemaining(seconds);
    try {
      if (next) localStorage.setItem(key, JSON.stringify(next));
      else localStorage.removeItem(key);
      setStorageFailed(false);
    } catch {
      setStorageFailed(true);
    }
  }

  function start(duration: number, nextAction: ReminderAction, now: number) {
    change({ action: nextAction, deadline: now + duration * 60_000 }, duration * 60);
  }

  const duration = reminderMinutes(minutes);
  const due = !!reminder && remaining === 0;
  const next = reminder ? REMINDER_ACTIONS[reminder.action] : null;

  return (
    <div className="mt-3 rounded-xl border border-line p-3">
      <details>
        <summary className="min-h-8 cursor-pointer font-semibold focus-visible:outline-2">
          Processing reminders{next && <span className="ml-2 text-sm font-normal text-muted">{due ? `${next.label} due` : "Timer running"}</span>}
        </summary>
        <div className="mt-2 space-y-3 text-sm">
          <p className="text-muted">Set the time and action for this client. Keep the appointment open to see the reminder.</p>
          {reminder && next && (
            <div className="space-y-2 rounded-xl border border-line bg-background p-3">
              <p className="font-semibold">Next action · {next.label}</p>
              {!due && <p className="font-mono text-xl tabular-nums" role="timer" aria-label="Time remaining">{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")}</p>}
              <div className="flex flex-wrap gap-2">
                {due ? <button type="button" className="staff-primary" onClick={() => change(null)}>{next.done}</button>
                  : <button type="button" className="staff-control" onClick={() => change(null)}>Clear reminder</button>}
              </div>
              {due && reminder.action === "check" && (
                <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Recheck client">
                  <span className="text-muted">Recheck in</span>
                  {recheckMinutes.map((amount) => <button type="button" key={amount} className="staff-control" onClick={() => start(amount, "check", Date.now())}>{amount} min</button>)}
                </div>
              )}
            </div>
          )}
          <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
            event.preventDefault();
            if (ready && duration !== null) start(duration, action, Date.now());
          }}>
            <label className="grid gap-1 font-semibold">Minutes
              <input type="number" min={1} max={MAX_REMINDER_MINUTES} step={1} required inputMode="numeric"
                className="min-h-11 w-20 rounded-xl border border-line bg-background px-2" value={minutes} onChange={(event) => setMinutes(event.target.value)} />
            </label>
            <label className="grid gap-1 font-semibold">Remind me to
              <select className="min-h-11 rounded-xl border border-line bg-background px-2" value={action} onChange={(event) => setAction(event.target.value as ReminderAction)}>
                <option value="check">Check client</option>
                <option value="rinse">Rinse</option>
              </select>
            </label>
            <button type="submit" className="staff-primary" disabled={!ready || duration === null}>{reminder ? "Replace reminder" : "Start reminder"}</button>
          </form>
          {storageFailed && <p role="status" className="text-muted">This browser couldn’t save the reminder. Keep this appointment open.</p>}
        </div>
      </details>
      <p role="status" className={due && next ? "mt-1 text-sm font-semibold" : "sr-only"}>{due && next ? `Reminder due · ${next.label}.` : ""}</p>
    </div>
  );
}
