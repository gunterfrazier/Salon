"use client";

import { useViewerZone } from "@/lib/time/viewer";
import { formatTime } from "@/lib/time/zone";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useHardwareScanner } from "@/components/useHardwareScanner";
import { Escpos } from "@/lib/print/escpos";
import { canBluetooth, canUsb, fromBase64, pickBluetooth, pickUsb, printPage, savedPrinter, savePrinter, sendBytes, type SavedPrinter } from "@/lib/print/device";
import { slipKind, type JobKind } from "@/lib/print/jobs";
import { SCANNER_KEY, type ScannerMode } from "@/lib/ui/scanner";
import { claimJob, finishJob, recentJobs, slipBytes, stationCheckIn } from "./actions";

const card = "space-y-3 rounded-2xl border border-line bg-surface p-4";
const btn = "rounded-lg border border-line px-3 py-2 text-sm font-semibold hover:bg-background disabled:opacity-60";
const primary = "rounded-lg bg-foreground px-4 py-2.5 font-semibold text-background disabled:opacity-60";
const STATION_KEY = "cv_print_station";
const KIND: Record<string, string> = { receipt: "Receipt", gift_card: "Gift card", appointment_card: "Appointment card", labels: "Labels" };
const STATUS: Record<string, string> = { queued: "Waiting", printing: "Printing", printed: "Printed", failed: "Didn't print", cancelled: "Cancelled" };

export default function PrintersView({ tz }: { tz: string }) {
  const view = useViewerZone(tz);
  const [printer, setPrinter] = useState<SavedPrinter | null>(null);
  const [support, setSupport] = useState({ bt: false, usb: false });
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [station, setStation] = useState<{ on: boolean; id: string | null; name: string }>({ on: false, id: null, name: "Front desk" });
  const [log, setLog] = useState<string[]>([]);
  const [jobs, setJobs] = useState<{ id: string; kind: string; status: string; error: string | null; at: string }[]>([]);
  const [scanner, setScanner] = useState<ScannerMode>("camera");
  const [lastScan, setLastScan] = useState<string | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    // Device settings live in this browser.
    /* eslint-disable react-hooks/set-state-in-effect -- reading this device's saved settings once */
    setPrinter(savedPrinter());
    setSupport({ bt: canBluetooth(), usb: canUsb() });
    try {
      const s = JSON.parse(localStorage.getItem(STATION_KEY) ?? "null") as { on: boolean; id: string | null; name: string } | null;
      if (s) setStation(s);
      setScanner((localStorage.getItem(SCANNER_KEY) as ScannerMode | null) === "hardware" ? "hardware" : "camera");
    } catch { /* private mode */ }
    /* eslint-enable react-hooks/set-state-in-effect */
    recentJobs().then(setJobs).catch(() => null);
  }, []);

  useHardwareScanner((code) => setLastScan(code));

  const keepStation = (s: typeof station) => {
    setStation(s);
    try { localStorage.setItem(STATION_KEY, JSON.stringify(s)); } catch { /* private mode */ }
  };
  const note = (line: string) => setLog((l) => [`${formatTime(new Date(), view)} · ${line}`, ...l].slice(0, 20));

  const connect = (kind: "bluetooth" | "usb") => start(async () => {
    try {
      const name = kind === "bluetooth" ? await pickBluetooth() : await pickUsb();
      const p: SavedPrinter = { kind, name, width: printer?.width ?? 80, drawer: printer?.drawer ?? false };
      savePrinter(p);
      setPrinter(p);
      setMsg(`${name} connected. Print a test to check it.`);
    } catch (e) {
      if (e instanceof Error && /cancel|chosen|No device/i.test(e.message)) return;
      setMsg(e instanceof Error ? e.message : "Couldn't connect.");
    }
  });
  const useSystem = () => { const p: SavedPrinter = { kind: "system", name: "Print dialog", width: printer?.width ?? 80, drawer: false }; savePrinter(p); setPrinter(p); setMsg("This device will use the print dialog (any printer it can reach: Wi-Fi, AirPrint, Mopria, USB with a driver)."); };
  const update = (patch: Partial<SavedPrinter>) => { if (!printer) return; const p = { ...printer, ...patch }; savePrinter(p); setPrinter(p); };
  const test = () => start(async () => {
    if (!printer || printer.kind === "system") { window.print(); return; }
    try {
      const p = new Escpos(printer.width).align("center").bold(true).line("Chairvana").bold(false).line("Test print").line(new Date().toLocaleString()).rule().line("If you can read this, you're set.");
      if (printer.drawer) p.drawer();
      await sendBytes(printer.kind, p.cut().build());
      setMsg("Test sent.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "The printer didn't answer.");
    }
  });

  /** One pass of the print station: check in, take a job, print it, report back. */
  const tick = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const p = savedPrinter();
      const receipt = !!p && p.kind !== "system";
      const s = await stationCheckIn({ id: station.id, name: station.name, receipt, page: true });
      if (!s.ok) { note(s.error); return; }
      if (s.id !== station.id) keepStation({ ...station, id: s.id });
      const r = await claimJob(s.id, receipt, true);
      if (!r.ok || !r.job) return;
      const job = r.job;
      try {
        for (let i = 0; i < job.copies; i++) {
          if (receipt && slipKind(job.kind as JobKind)) {
            const b = await slipBytes(job.kind as JobKind, job.payload, p!.width);
            if (!b.ok) throw new Error(b.error);
            await sendBytes(p!.kind as "bluetooth" | "usb", fromBase64(b.bytes));
          } else {
            await printPage(job.page);
          }
        }
        await finishJob(job.id, true);
        note(`Printed: ${KIND[job.kind] ?? job.kind}`);
      } catch (e) {
        await finishJob(job.id, false, e instanceof Error ? e.message : "Failed");
        note(`Didn't print ${KIND[job.kind] ?? job.kind}: ${e instanceof Error ? e.message : "failed"}`);
      }
      recentJobs().then(setJobs).catch(() => null);
    } finally {
      busy.current = false;
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- station changes restart the loop below
  }, [station.id, station.name]);

  useEffect(() => {
    if (!station.on) return;
    void tick();
    const t = setInterval(() => void tick(), 4000);
    return () => clearInterval(t);
  }, [station.on, tick]);

  return (
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-4">
      <header>
        <h1 className="font-display text-3xl">Printers &amp; scanners</h1>
        <p className="text-sm text-muted">Settings here are for this device only. Set up each tablet, phone or computer where it&apos;s used.</p>
      </header>
      {msg && <p role="status" className="rounded-xl border border-line bg-surface p-3 text-sm font-semibold">{msg}</p>}

      <section aria-labelledby="printer-h" className={card}>
        <h2 id="printer-h" className="text-lg font-semibold">This device&apos;s printer</h2>
        <p className="text-sm">{printer ? <>Using <span className="font-semibold">{printer.name}</span>{printer.kind === "bluetooth" ? " (Bluetooth)" : printer.kind === "usb" ? " (USB)" : ""}.</> : "No printer set up yet."}</p>
        <div className="flex flex-wrap gap-2">
          <button disabled={pending || !support.bt} onClick={() => connect("bluetooth")} className={btn}>Bluetooth receipt printer</button>
          <button disabled={pending || !support.usb} onClick={() => connect("usb")} className={btn}>USB receipt printer</button>
          <button disabled={pending} onClick={useSystem} className={btn}>Regular printer (print dialog)</button>
        </div>
        {!support.bt && !support.usb && <p className="text-sm text-muted">This browser can&apos;t connect to receipt printers directly. Use Chrome or Edge on Android, Windows, Mac or a Chromebook, or use the print dialog.</p>}
        {printer && printer.kind !== "system" && (
          <div className="flex flex-wrap items-center gap-4 text-sm">
            <label className="flex items-center gap-2">Paper
              <select value={printer.width} onChange={(e) => update({ width: Number(e.target.value) === 58 ? 58 : 80 })} className="rounded-lg border border-line bg-background px-2 py-1.5">
                <option value={80}>80 mm (3 in)</option><option value={58}>58 mm (2 ¼ in)</option>
              </select>
            </label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={printer.drawer} onChange={(e) => update({ drawer: e.target.checked })} className="size-4" /> Open the cash drawer on test prints</label>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {printer && <button disabled={pending} onClick={test} className={primary}>Print a test</button>}
          {printer && <button disabled={pending} onClick={() => { savePrinter(null); setPrinter(null); }} className="text-sm underline">Forget this printer</button>}
        </div>
        <p className="text-xs text-muted">Receipt printers: most Bluetooth and USB thermal printers that speak ESC/POS (Epson TM, Star in ESC/POS mode, Munbyn, Rongta and similar). Pair Bluetooth printers here, not in the phone&apos;s settings. Gift cards, appointment cards and labels can also use any regular, label or card printer through the print dialog.</p>
      </section>

      <section aria-labelledby="station-h" className={card}>
        <h2 id="station-h" className="text-lg font-semibold">Print for other devices</h2>
        <p className="text-sm text-muted">Turn this on for the device next to the printer, and keep this page open on it. Phones and other tablets can then tap “Print on another device” to print here.</p>
        <label className="block space-y-1 text-sm"><span className="font-semibold">Name this printer</span>
          <input value={station.name} onChange={(e) => keepStation({ ...station, name: e.target.value })} maxLength={60} className="w-full rounded-lg border border-line bg-background px-3 py-2" />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={station.on} onChange={(e) => keepStation({ ...station, on: e.target.checked })} className="size-5" />
          Print jobs from other devices on this one
        </label>
        {station.on && <p className="text-sm font-semibold" role="status">Ready. Leave this page open{printer?.kind === "system" || !printer ? " (pages open the print dialog here; for no-click printing, connect a receipt printer)" : ""}.</p>}
        {log.length > 0 && <ul className="text-xs text-muted">{log.map((l, i) => <li key={i}>{l}</li>)}</ul>}
        {jobs.length > 0 && (
          <details>
            <summary className="cursor-pointer text-sm underline">Recent print jobs</summary>
            <ul className="mt-2 divide-y divide-line text-sm">
              {jobs.map((j) => <li key={j.id} className="flex justify-between gap-2 py-1.5"><span>{KIND[j.kind] ?? j.kind}</span><span className="text-muted">{STATUS[j.status] ?? j.status}{j.error ? ` · ${j.error}` : ""} · {formatTime(new Date(j.at), view)}</span></li>)}
            </ul>
          </details>
        )}
      </section>

      <section aria-labelledby="scanner-h" className={card}>
        <h2 id="scanner-h" className="text-lg font-semibold">Barcode scanner</h2>
        <fieldset className="space-y-2">
          <legend className="sr-only">How this device scans barcodes</legend>
          {([["camera", "This device's camera", "Tap Scan on the register or in Inventory."], ["hardware", "Wired or Bluetooth scanner", "Plug it in by USB, or pair it in the device's Bluetooth settings as a keyboard (HID mode). Then just scan on the register or in Inventory; no tap needed."]] as const).map(([k, l, h]) => (
            <label key={k} className="flex items-start gap-3 rounded-xl border border-line p-3 text-sm">
              <input type="radio" name="scanner" checked={scanner === k} onChange={() => { setScanner(k); try { localStorage.setItem(SCANNER_KEY, k); } catch { /* private mode */ } }} className="mt-1 size-4" />
              <span><span className="font-semibold">{l}</span><span className="block text-muted">{h}</span></span>
            </label>
          ))}
        </fieldset>
        <p className="text-sm" role="status">Test: scan any barcode now. {lastScan ? <>Read <span className="font-mono font-semibold">{lastScan}</span>.</> : "Waiting…"}</p>
        <p className="text-xs text-muted">Wired and Bluetooth scanners always work on the register and in Inventory, whichever you pick; the choice decides what the Scan button does. Set the scanner to end each scan with Enter (most do out of the box).</p>
      </section>
    </main>
  );
}
