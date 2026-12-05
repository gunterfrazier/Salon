"use client";

import { useActionState, useEffect, useState } from "react";
import { hqEnrollTotp, hqVerifyTotp, type FormState } from "../auth-actions";

/** First time: scan a QR code into an authenticator app, then type its code. After that: just the code. */
export default function TwoStepForm({ enrolled }: { enrolled: boolean }) {
  const [s, act, busy] = useActionState(hqVerifyTotp, { status: "idle" } as FormState);
  const [setup, setSetup] = useState<{ factorId: string; qr: string; secret: string } | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (enrolled) return;
    let live = true;
    hqEnrollTotp().then((r) => { if (!live) return; if (r.ok) setSetup(r); else setErr(r.error); });
    return () => { live = false; };
  }, [enrolled]);
  return (
    <form action={act} className="space-y-3">
      {!enrolled && (
        <div className="space-y-2 text-sm">
          <p>1. Open an authenticator app on your phone and scan this code.</p>
          {setup ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={setup.qr} alt="QR code for your authenticator app" className="mx-auto size-44 rounded-xl bg-white p-2" />
              <details className="text-xs text-muted"><summary className="cursor-pointer">Can&rsquo;t scan? Type this key instead</summary><p className="mt-1 break-all font-mono text-foreground">{setup.secret}</p></details>
              <input type="hidden" name="factorId" value={setup.factorId} />
            </>
          ) : <p className="text-muted">{err || "Making your code…"}</p>}
          <p>2. Type the 6-digit code it shows.</p>
        </div>
      )}
      <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]*" maxLength={7} required placeholder="123456" aria-label="6-digit code" className="w-full rounded-xl border border-line bg-background px-3 py-3 text-center font-mono text-2xl tracking-[0.3em]" />
      {s.status === "error" && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{s.message}</p>}
      <button disabled={busy || (!enrolled && !setup)} className="w-full rounded-full bg-foreground px-4 py-2.5 font-semibold text-background disabled:opacity-60">{busy ? "Checking…" : enrolled ? "Continue" : "Turn on and continue"}</button>
    </form>
  );
}
