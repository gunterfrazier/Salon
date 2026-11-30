"use client";

import { useEffect, useState } from "react";

export default function ProcessingTimer({ appointmentId }: { appointmentId: string }) {
  const key = `chairvana.processing.${appointmentId}`;
  const [minutes, setMinutes] = useState(20);
  const [end, setEnd] = useState<number | null>(null);
  const [remaining, setRemaining] = useState(0);

  useEffect(() => {
    const tick = () => {
      let deadline: number | null = null;
      try {
        const saved = localStorage.getItem(key);
        deadline = saved !== null && Number.isFinite(Number(saved)) ? Number(saved) : null;
      } catch {
        // Keep the in-memory timer available when storage is blocked.
      }
      if (deadline !== null) {
        setEnd(deadline);
        setRemaining(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
      }
    };
    const initial = setTimeout(tick, 0);
    return () => clearTimeout(initial);
  }, [key]);

  useEffect(() => {
    if (end === null) return;
    const update = () => setRemaining(Math.max(0, Math.ceil((end - Date.now()) / 1000)));
    const first = setTimeout(update, 0);
    const interval = setInterval(update, 1000);
    return () => { clearTimeout(first); clearInterval(interval); };
  }, [end]);

  function change(deadline: number | null) {
    setEnd(deadline);
    setRemaining(deadline === null ? 0 : Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    try {
      if (deadline === null) localStorage.removeItem(key);
      else localStorage.setItem(key, String(deadline));
    } catch {
      // The current page can still run the timer.
    }
  }

  return (
    <details className="mt-3 rounded-xl border border-line p-3">
      <summary className="cursor-pointer font-semibold">Processing timer</summary>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-2">Minutes
          <input type="number" min={1} max={180} className="w-20 rounded-lg border border-muted bg-background px-2 py-2" value={minutes} onChange={(event) => setMinutes(Number(event.target.value))} />
        </label>
        <button type="button" className="rounded-lg border border-line px-3 py-2 disabled:opacity-40" disabled={!Number.isInteger(minutes) || minutes < 1 || minutes > 180}
          onClick={() => change(Date.now() + minutes * 60_000)}>{end === null ? "Start timer" : "Restart timer"}</button>
        {end !== null && <button type="button" className="px-2 py-2 underline" onClick={() => change(null)}>Clear timer</button>}
      </div>
      {end !== null && (remaining > 0
        ? <p className="mt-2 font-mono text-lg tabular-nums" role="timer">{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")}</p>
        : <p role="status" className="mt-2 font-semibold">Processing time is up.</p>)}
    </details>
  );
}
