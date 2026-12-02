"use client";

/**
 * This device's printer. Receipt printers connect straight from the browser
 * (Chrome or Edge) over Bluetooth or USB and print without a dialog. Anything
 * else (a regular office printer, AirPrint or Mopria printers, label printers
 * with a driver) uses the browser's print dialog.
 */

import type { PaperWidth } from "./escpos";

export type PrinterKind = "bluetooth" | "usb" | "system";
export interface SavedPrinter {
  kind: PrinterKind;
  name: string;
  width: PaperWidth;
  /** Pop the cash drawer (wired to the printer) after a cash sale. */
  drawer: boolean;
}

const KEY = "cv_printer";

export function savedPrinter(): SavedPrinter | null {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? "null") as SavedPrinter | null;
    return p && ["bluetooth", "usb", "system"].includes(p.kind) ? { ...p, width: p.width === 58 ? 58 : 80, drawer: !!p.drawer } : null;
  } catch {
    return null;
  }
}

export function savePrinter(p: SavedPrinter | null) {
  try {
    if (p) localStorage.setItem(KEY, JSON.stringify(p));
    else localStorage.removeItem(KEY);
  } catch {
    // Private mode: the choice lasts for this visit only.
  }
}

/** Can this browser talk to printers directly? */
export const canBluetooth = () => typeof navigator !== "undefined" && "bluetooth" in navigator;
export const canUsb = () => typeof navigator !== "undefined" && "usb" in navigator;

// Minimal shapes of the Web Bluetooth and WebUSB objects used here.
interface BtChar { properties: { write: boolean; writeWithoutResponse: boolean }; writeValue?: (d: BufferSource) => Promise<void>; writeValueWithoutResponse?: (d: BufferSource) => Promise<void>; writeValueWithResponse?: (d: BufferSource) => Promise<void> }
interface BtService { getCharacteristics(): Promise<BtChar[]> }
interface BtServer { connected: boolean; connect(): Promise<BtServer>; getPrimaryServices(): Promise<BtService[]> }
interface BtDevice { name?: string; gatt?: BtServer }
interface UsbEndpoint { endpointNumber: number; direction: "in" | "out"; type: string }
interface UsbAlt { interfaceClass: number; endpoints: UsbEndpoint[] }
interface UsbIface { interfaceNumber: number; alternate: UsbAlt; alternates: UsbAlt[] }
interface UsbDevice { productName?: string; opened: boolean; configuration: { interfaces: UsbIface[] } | null; open(): Promise<void>; selectConfiguration(n: number): Promise<void>; claimInterface(n: number): Promise<void>; transferOut(ep: number, d: BufferSource): Promise<unknown> }

/** Services common Bluetooth receipt printers use for their print channel. */
const BT_SERVICES = [
  "000018f0-0000-1000-8000-00805f9b34fb",
  "0000ff00-0000-1000-8000-00805f9b34fb",
  "0000ffe0-0000-1000-8000-00805f9b34fb",
  "0000fee7-0000-1000-8000-00805f9b34fb",
  "49535343-fe7d-4ae5-8fa9-9fafd205e455",
  "e7810a71-73ae-499d-8c15-faa9aef0c3f2",
];
/** USB: the printer class, plus makers whose receipt printers report their own class. */
const USB_FILTERS = [{ classCode: 7 }, { vendorId: 0x04b8 }, { vendorId: 0x0519 }, { vendorId: 0x0416 }, { vendorId: 0x0fe6 }, { vendorId: 0x1fc9 }, { vendorId: 0x28e9 }];

let bt: { device: BtDevice; char: BtChar } | null = null;
let usb: { device: UsbDevice; endpoint: number } | null = null;

async function writableChar(device: BtDevice): Promise<BtChar> {
  const server = device.gatt!.connected ? device.gatt! : await device.gatt!.connect();
  for (const s of await server.getPrimaryServices()) {
    for (const c of await s.getCharacteristics()) if (c.properties.writeWithoutResponse || c.properties.write) return c;
  }
  throw new Error("That Bluetooth device doesn't accept print data. Check it's a receipt printer.");
}

/** Ask for a Bluetooth printer (needs a tap: browsers only show the picker after one). */
export async function pickBluetooth(): Promise<string> {
  const nav = navigator as unknown as { bluetooth: { requestDevice(o: unknown): Promise<BtDevice> } };
  const device = await nav.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: BT_SERVICES });
  bt = { device, char: await writableChar(device) };
  return device.name ?? "Bluetooth printer";
}

async function openUsb(device: UsbDevice): Promise<number> {
  if (!device.opened) await device.open();
  if (!device.configuration) await device.selectConfiguration(1);
  for (const iface of device.configuration!.interfaces) {
    const out = iface.alternate.endpoints.find((e) => e.direction === "out" && e.type === "bulk");
    if (!out) continue;
    await device.claimInterface(iface.interfaceNumber);
    return out.endpointNumber;
  }
  throw new Error("Couldn't find the printer's data channel. On Windows, use the regular print option for printers that have a driver installed.");
}

/** Ask for a USB printer. */
export async function pickUsb(): Promise<string> {
  const nav = navigator as unknown as { usb: { requestDevice(o: unknown): Promise<UsbDevice> } };
  const device = await nav.usb.requestDevice({ filters: USB_FILTERS });
  usb = { device, endpoint: await openUsb(device) };
  return device.productName ?? "USB printer";
}

/** Reconnect to the printer chosen before, without asking again where the browser allows it. */
async function ready(kind: PrinterKind): Promise<void> {
  if (kind === "usb" && !usb) {
    const nav = navigator as unknown as { usb: { getDevices(): Promise<UsbDevice[]> } };
    const [device] = await nav.usb.getDevices();
    if (!device) throw new Error("Reconnect the USB printer on the Printers page.");
    usb = { device, endpoint: await openUsb(device) };
  }
  if (kind === "bluetooth" && !bt) {
    const nav = navigator as unknown as { bluetooth: { getDevices?: () => Promise<BtDevice[]> } };
    const [device] = nav.bluetooth.getDevices ? await nav.bluetooth.getDevices() : [];
    if (!device) {
      // The browser forgot it: ask again (this runs from a tap, so the picker may open).
      await pickBluetooth();
      return;
    }
    bt = { device, char: await writableChar(device) };
  }
}

/** Send printer bytes, in small pieces (Bluetooth printers take about 180 bytes at a time). */
export async function sendBytes(kind: "bluetooth" | "usb", bytes: Uint8Array): Promise<void> {
  await ready(kind);
  if (kind === "usb") {
    for (let i = 0; i < bytes.length; i += 4096) await usb!.device.transferOut(usb!.endpoint, bytes.slice(i, i + 4096));
    return;
  }
  const c = bt!.char;
  for (let i = 0; i < bytes.length; i += 180) {
    const part = bytes.slice(i, i + 180);
    if (c.properties.writeWithoutResponse && c.writeValueWithoutResponse) await c.writeValueWithoutResponse(part);
    else if (c.writeValueWithResponse) await c.writeValueWithResponse(part);
    else await c.writeValue!(part);
    // Give slow printers a moment to empty their buffer.
    await new Promise((r) => setTimeout(r, 20));
  }
}

/** Print a page of this app with the browser's print dialog, without leaving the current screen. */
export function printPage(url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const frame = document.createElement("iframe");
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
    frame.src = url;
    const done = () => setTimeout(() => frame.remove(), 60_000);
    frame.onload = () => {
      // Let pictures and codes draw first.
      setTimeout(() => {
        try {
          frame.contentWindow?.focus();
          frame.contentWindow?.print();
          resolve();
        } catch (e) {
          reject(e instanceof Error ? e : new Error("Couldn't open the print dialog."));
        }
        done();
      }, 800);
    };
    frame.onerror = () => { reject(new Error("Couldn't load what to print.")); done(); };
    document.body.appendChild(frame);
  });
}

export const fromBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
