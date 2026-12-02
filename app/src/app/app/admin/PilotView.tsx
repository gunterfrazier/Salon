"use client";

import { useState, useTransition } from "react";
import { BOOKING_STEP_LABELS, type FunnelStep, type SetupSummary } from "@/lib/platform/pilot";
import type { Rollout, RolloutKey, RolloutMode } from "@/lib/rollout";
import { STEPS } from "@/lib/setup/steps";
import { setPilotSalon, setRollout } from "./actions";

const LABELS: Record<RolloutKey, { name: string; about: string }> = {
  onboarding_wizard: { name: "Owner setup", about: "The setup steps for owners, and holding a new salon's online booking until the owner publishes it." },
  guest_booking_layout: { name: "Phone booking design", about: "The full-photo booking screen guests see on phones." },
};
const MODES: [RolloutMode, string][] = [["off", "Off"], ["pilot", "Pilot salons"], ["all", "Everyone"]];
const STEP_NAMES: Record<string, string> = Object.fromEntries(STEPS.map((s) => [s.key, s.label]));

type Funnels = { photo: FunnelStep[]; classic: FunnelStep[]; pilotPhoto: FunnelStep[] };

/** Rollout controls and pilot numbers for the owner setup and the phone booking design. */
export default function PilotView({ salons, rollouts, setup, setupBySalon, funnel }: {
  salons: { id: string; name: string }[];
  rollouts: Record<RolloutKey, Rollout>;
  setup: SetupSummary;
  setupBySalon: Record<string, { step: string; completed: boolean; launched: boolean }>;
  funnel: Funnels;
}) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>, done: string) =>
    start(async () => {
      const r = await fn();
      setMsg(r.ok ? { ok: true, text: done } : { ok: false, text: r.error });
    });

  return (
    <section className="space-y-3 rounded-xl border border-line bg-surface p-4" aria-labelledby="rollout-title">
      <div>
        <h2 id="rollout-title" className="font-semibold">Rollout</h2>
        <p className="text-sm text-muted">Each can be paused on its own. Pausing keeps everything salons set up and every booking.</p>
      </div>
      {msg && <p role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "" : "font-semibold text-red-700 dark:text-red-300"}`}>{msg.text}</p>}

      {(Object.keys(LABELS) as RolloutKey[]).map((key) => {
        const r = rollouts[key];
        const label = LABELS[key];
        return (
          <fieldset key={key} className="space-y-2 rounded-xl border border-line p-3" disabled={pending}>
            <legend className="px-1 font-semibold">{label.name}</legend>
            <p className="text-sm text-muted">{label.about}</p>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={`${label.name}: who gets it`}>
              {MODES.map(([mode, text]) => (
                <button key={mode} type="button" role="radio" aria-checked={r.mode === mode}
                  className={`min-h-10 rounded-full border px-3 text-sm ${r.mode === mode ? "border-foreground bg-foreground font-semibold text-background" : "border-line"}`}
                  onClick={() => run(() => setRollout(key, mode, r.newSalons), `${label.name}: ${text.toLowerCase()}.`)}>
                  {text}
                </button>
              ))}
            </div>
            {r.mode === "pilot" && (
              <>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={r.newSalons} onChange={(e) => run(() => setRollout(key, r.mode, e.target.checked), e.target.checked ? "New salons will join the pilot." : "New salons won't join the pilot.")} />
                  New salons join the pilot
                </label>
                <details className="text-sm">
                  <summary className="cursor-pointer">Pilot salons ({r.pilot.length})</summary>
                  <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto">
                    {salons.map((s) => (
                      <li key={s.id}>
                        <label className="flex min-h-9 items-center gap-2">
                          <input type="checkbox" checked={r.pilot.includes(s.id)} onChange={(e) => run(() => setPilotSalon(key, s.id, e.target.checked), `${s.name} ${e.target.checked ? "joined" : "left"} the ${label.name.toLowerCase()} pilot.`)} />
                          {s.name}
                          {key === "onboarding_wizard" && setupBySalon[s.id] && (
                            <span className="text-xs text-muted">
                              · {setupBySalon[s.id].completed ? "setup finished" : `on ${STEP_NAMES[setupBySalon[s.id].step] ?? setupBySalon[s.id].step}`}{setupBySalon[s.id].launched ? ", booking published" : ""}
                            </span>
                          )}
                        </label>
                      </li>
                    ))}
                  </ul>
                </details>
              </>
            )}
          </fieldset>
        );
      })}

      <div className="space-y-2 rounded-xl border border-line p-3">
        <h3 className="font-semibold">Owner setup</h3>
        <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          <Stat label="Started" value={setup.started} />
          <Stat label="Finished" value={setup.completed} />
          <Stat label="Booking published" value={setup.launched} />
          <Stat label="Time to publish" value={setup.medianHoursToLaunch === null ? "—" : `${setup.medianHoursToLaunch} h`} hint="middle salon" />
        </dl>
        {Object.keys(setup.openByStep).length > 0 && (
          <p className="text-sm text-muted">Still in setup: {Object.entries(setup.openByStep).map(([s, n]) => `${STEP_NAMES[s] ?? s} ${n}`).join(" · ")}</p>
        )}
      </div>

      <div className="space-y-2 rounded-xl border border-line p-3">
        <h3 className="font-semibold">Guest booking, last 30 days</h3>
        <p className="text-sm text-muted">Guests who reached each step, and the share who went on from the step before.</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <Funnel title="Phone design, pilot salons" steps={funnel.pilotPhoto} />
          <Funnel title="Phone design, all" steps={funnel.photo} />
          <Funnel title="Current design" steps={funnel.classic} />
        </div>
      </div>
    </section>
  );
}

function Stat({ label, value, hint }: { label: string; value: number | string; hint?: string }) {
  return (
    <div className="rounded-lg bg-background p-2">
      <dt className="text-xs text-muted">{label}{hint ? ` (${hint})` : ""}</dt>
      <dd className="text-lg font-semibold">{value}</dd>
    </div>
  );
}

function Funnel({ title, steps }: { title: string; steps: FunnelStep[] }) {
  return (
    <div className="rounded-lg bg-background p-2 text-sm">
      <p className="mb-1 font-semibold">{title}</p>
      <table className="w-full">
        <tbody>
          {steps.map((s) => (
            <tr key={s.step}>
              <th scope="row" className="py-0.5 text-left font-normal text-muted">{BOOKING_STEP_LABELS[s.step]}</th>
              <td className="py-0.5 text-right tabular-nums">{s.count}</td>
              <td className="w-12 py-0.5 text-right text-xs text-muted tabular-nums">{s.kept === null ? "" : `${s.kept}%`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
