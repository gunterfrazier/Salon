"use client";

import { useState, useTransition } from "react";
import { setKioskPin } from "../actions";

export default function KioskPin({ hasPin }: { hasPin: boolean }) {
  const [pin, setPin] = useState("");
  const [set, setSet] = useState(hasPin);
  const [msg, setMsg] = useState("");
  const [busy, start] = useTransition();
  return (
    <div className="mt-2 flex flex-wrap items-end gap-2 text-sm">
      <label>{set ? "New PIN" : "PIN"}<input type="password" inputMode="numeric" maxLength={6} autoComplete="new-password" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} className="mt-1 block w-32 rounded-xl border border-line bg-background px-3 py-2" /></label>
      <button disabled={busy || pin.length < 4} onClick={() => start(async () => { const r = await setKioskPin(pin); setMsg(r.ok ? "PIN saved." : r.error); if (r.ok) { setSet(true); setPin(""); } })} className="rounded-full bg-foreground px-4 py-2 font-semibold text-background disabled:opacity-50">{set ? "Change PIN" : "Set PIN"}</button>
      {set && <button disabled={busy} onClick={() => start(async () => { await setKioskPin(""); setSet(false); setMsg("Kiosk PIN removed."); })} className="text-xs underline">Turn off kiosk sign-in</button>}
      {msg && <p role="status" className="w-full text-muted">{msg}</p>}
    </div>
  );
}
