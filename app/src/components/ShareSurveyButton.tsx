"use client";

import { useState, useTransition } from "react";
import { shareSurvey, textSurvey } from "@/app/app/settings/surveys/actions";
import QRCode from "./QRCode";
import { StaffDialog } from "./StaffDialog";

/** The front desk shares a finished visit's survey: QR code to scan, a link to copy, or a text. */
export default function ShareSurveyButton({ appointmentId, className = "" }: { appointmentId: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const [info, setInfo] = useState<{ url: string; status: string; reachable: boolean } | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, start] = useTransition();
  const load = () => start(async () => {
    setMsg("");
    const r = await shareSurvey(appointmentId);
    if (!r.ok) { setMsg(r.error); setOpen(true); return; }
    setInfo(r);
    setOpen(true);
  });
  return (
    <>
      <button type="button" onClick={load} disabled={busy} className={className}>{busy && !open ? "…" : "Survey"}</button>
      {open && (
        <StaffDialog title="Client survey" onClose={() => setOpen(false)}>
          {info ? (
            <div className="space-y-3 text-center">
              {info.status === "completed" ? <p className="font-semibold">They&rsquo;ve already finished it. Thank you!</p> : (
                <>
                  <p className="text-sm text-muted">Have them scan this with their phone camera:</p>
                  <div className="mx-auto w-fit rounded-xl bg-white p-3"><QRCode text={info.url} className="size-48" label="Survey QR code" /></div>
                  <div className="flex flex-wrap justify-center gap-2">
                    <button type="button" className="rounded-full border border-line px-4 py-2 text-sm font-semibold" onClick={() => navigator.clipboard?.writeText(info.url).then(() => setMsg("Link copied."), () => setMsg(info.url))}>Copy link</button>
                    {info.reachable && <button type="button" disabled={busy} className="rounded-full bg-foreground px-4 py-2 text-sm font-semibold text-background" onClick={() => start(async () => { const r = await textSurvey(appointmentId); setMsg(r.ok ? "Sent." : r.error); })}>Text or email it</button>}
                  </div>
                </>
              )}
            </div>
          ) : null}
          {msg && <p role="status" className="mt-3 text-center text-sm">{msg}</p>}
        </StaffDialog>
      )}
    </>
  );
}
