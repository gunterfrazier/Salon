"use client";

import { useState, useTransition } from "react";
import { onlineStations, sendToStation, slipBytes } from "@/app/app/print-station/actions";
import { fromBase64, savedPrinter, sendBytes } from "@/lib/print/device";
import type { JobKind } from "@/lib/print/jobs";

const btn = "rounded-lg border border-current px-4 py-2 text-sm font-semibold disabled:opacity-60";
const primary = "rounded-lg bg-black px-4 py-2 text-sm font-semibold text-white disabled:opacity-60";

/**
 * Print buttons for a printable page: print here (straight to this device's
 * receipt printer when it has one, else the print dialog), or send it to a
 * printer on another device. Hidden when printing.
 */
export default function PrintActions({ kind, payload, slip = true, back = true }: { kind: JobKind; payload: Record<string, unknown>; slip?: boolean; back?: boolean }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [stations, setStations] = useState<{ id: string; name: string }[] | null>(null);
  const [pick, setPick] = useState("");

  const printHere = () => start(async () => {
    setMsg(null);
    const p = savedPrinter();
    if (slip && p && p.kind !== "system") {
      const r = await slipBytes(kind, payload, p.width);
      if (!r.ok) return setMsg(r.error);
      try {
        await sendBytes(p.kind, fromBase64(r.bytes));
        setMsg(`Printed on ${p.name}.`);
      } catch (e) {
        setMsg(`${e instanceof Error ? e.message : "The printer didn't answer."} You can use the print dialog instead.`);
      }
      return;
    }
    window.print();
  });

  return (
    <div className="no-print print:hidden mt-4 space-y-2 font-sans">
      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" disabled={pending} onClick={printHere} className={primary}>{pending ? "Printing…" : "Print"}</button>
        {stations === null ? (
          <button type="button" disabled={pending} className={btn} onClick={() => start(async () => { const s = await onlineStations(); setStations(s); setPick(s[0]?.id ?? ""); if (!s.length) setMsg("No other printer is online. Open the Printers page on the device next to the printer."); })}>Print on another device</button>
        ) : stations.length > 0 && (
          <span className="flex flex-wrap items-center gap-2">
            <label><span className="sr-only">Printer</span>
              <select value={pick} onChange={(e) => setPick(e.target.value)} className="rounded-lg border border-current bg-transparent px-2 py-2 text-sm">
                {stations.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
            <button type="button" disabled={pending} className={btn} onClick={() => start(async () => { const r = await sendToStation(kind, payload, pick || null); setMsg(r.ok ? r.message : r.error); })}>Send</button>
          </span>
        )}
        {back && <button type="button" onClick={() => history.back()} className={btn}>Back</button>}
      </div>
      {msg && <p role="status" className="text-center text-sm font-semibold">{msg}</p>}
    </div>
  );
}
