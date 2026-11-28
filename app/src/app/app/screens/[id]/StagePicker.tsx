"use client";

import { cleanStage, SIDE_PANELS, TRANSITIONS, type Stage } from "@/lib/screens/slides";

const LAYOUTS: { key: Stage["layout"]; label: string; hint: string }[] = [
  { key: "full", label: "Full screen", hint: "Slides only" },
  { key: "side", label: "Side panel", hint: "One thing stays up beside the slides" },
  { key: "ticker", label: "Ticker", hint: "A line runs along the bottom" },
  { key: "side-ticker", label: "Both", hint: "Side panel and ticker" },
];

/** A tiny drawing of each layout. */
function Shape({ k }: { k: Stage["layout"] }) {
  const side = k === "side" || k === "side-ticker";
  const tick = k === "ticker" || k === "side-ticker";
  return (
    <div aria-hidden="true" className="flex h-12 flex-col gap-1 rounded-md border border-line bg-background p-1">
      <div className="flex flex-1 gap-1">
        <div className="flex-1 rounded-sm bg-line" />
        {side && <div className="w-1/4 rounded-sm bg-accent/60" />}
      </div>
      {tick && <div className="h-1.5 rounded-sm bg-accent/60" />}
    </div>
  );
}

/** Layout (side panel, ticker), how slides change, and how much moves. */
export default function StagePicker({ stage, onChange }: { stage: Stage; onChange: (s: Stage) => void }) {
  const set = (patch: Partial<Stage>) => onChange(cleanStage({ ...stage, ...patch }));
  const hasSide = stage.layout === "side" || stage.layout === "side-ticker";
  const hasTicker = stage.layout === "ticker" || stage.layout === "side-ticker";
  return (
    <div className="space-y-4">
      <fieldset>
        <legend className="text-sm font-medium">Layout</legend>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {LAYOUTS.map((l) => (
            <button key={l.key} type="button" onClick={() => set({ layout: l.key })} aria-pressed={stage.layout === l.key} className={`rounded-xl border p-2 text-left text-sm ${stage.layout === l.key ? "border-accent ring-2 ring-accent" : "border-line"}`}>
              <Shape k={l.key} />
              <span className="mt-1.5 block font-semibold">{l.label}</span>
              <span className="block text-xs text-muted">{l.hint}</span>
            </button>
          ))}
        </div>
      </fieldset>

      {hasSide && (
        <label className="block text-sm">
          <span className="font-medium">In the side panel</span>
          <select value={stage.side} onChange={(e) => set({ side: e.target.value as Stage["side"] })} className="mt-1 w-full rounded-xl border border-line bg-background px-3 py-2 text-base">
            {SIDE_PANELS.map((p) => <option key={p.key} value={p.key}>{p.label}: {p.hint}</option>)}
          </select>
        </label>
      )}

      {hasTicker && (
        <div className="space-y-2">
          <label className="block text-sm">
            <span className="font-medium">Ticker lines</span>
            <span className="block text-xs text-muted">One per line, up to 6: holiday hours, a welcome, a reminder.</span>
            <textarea
              rows={3}
              value={stage.ticker.join("\n")}
              onChange={(e) => onChange({ ...stage, ticker: e.target.value.split("\n").slice(0, 6) })}
              onBlur={() => set({})}
              placeholder={"Closed Thursday for Thanksgiving\nGift cards available at the front desk"}
              className="mt-1 w-full rounded-xl border border-line bg-background px-3 py-2 text-base"
            />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="h-5 w-5" checked={stage.tickerSpecials} onChange={(e) => set({ tickerSpecials: e.target.checked })} />
            Add your active specials and their codes
          </label>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="font-medium">Between slides</span>
          <select value={stage.transition} onChange={(e) => set({ transition: e.target.value as Stage["transition"] })} className="mt-1 w-full rounded-xl border border-line bg-background px-3 py-2 text-base">
            {TRANSITIONS.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
          </select>
        </label>
        <label className="flex items-start gap-2 text-sm sm:mt-6">
          <input type="checkbox" className="mt-0.5 h-5 w-5" checked={stage.motion} onChange={(e) => set({ motion: e.target.checked })} />
          <span><span className="font-medium">Gentle motion</span><span className="block text-xs text-muted">Photos slowly zoom and headlines rise in. Off for less motion.</span></span>
        </label>
      </div>
    </div>
  );
}
