"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { deliverStop, missStop } from "../../actions";

const field = "mt-1 w-full rounded-xl border border-line bg-background px-3 py-2";

export default function DeliverForm({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [err, setErr] = useState("");
  const [missing, setMissing] = useState(false);
  const [why, setWhy] = useState("");
  const [busy, start] = useTransition();
  const pad = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [signed, setSigned] = useState(false);

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = pad.current!, r = c.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height] as const;
  };
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ctx = pad.current!.getContext("2d")!;
    ctx.lineWidth = 3; ctx.lineCap = "round"; ctx.strokeStyle = "#111";
    const [x, y] = point(e);
    ctx.beginPath(); ctx.moveTo(x, y);
    drawing.current = true;
    pad.current!.setPointerCapture(e.pointerId);
  };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const ctx = pad.current!.getContext("2d")!;
    const [x, y] = point(e);
    ctx.lineTo(x, y); ctx.stroke();
    setSigned(true);
  };
  const clear = () => { const c = pad.current!; c.getContext("2d")!.clearRect(0, 0, c.width, c.height); setSigned(false); };

  return (
    <div className="space-y-4">
      <form className="space-y-3 rounded-2xl border border-line bg-surface p-4 text-sm" onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        f.set("orderId", orderId);
        if (signed && pad.current) f.set("signature", pad.current.toDataURL("image/png"));
        start(async () => { setErr(""); const r = await deliverStop(f); if (!r.ok) return setErr(r.error); router.push("/hq/delivery"); });
      }}>
        <h2 className="font-semibold">Proof of delivery</h2>
        <label className="block">Received by<input name="receivedBy" className={field} placeholder="Their name, or Left at door" autoComplete="off" /></label>
        <label className="block">Photo<input name="photo" type="file" accept="image/*" capture="environment" className={field} /></label>
        <div>
          <div className="flex items-center justify-between"><span>Signature (optional)</span>{signed && <button type="button" onClick={clear} className="text-xs font-semibold underline">Clear</button>}</div>
          <canvas ref={pad} width={600} height={200} aria-label="Signature pad" onPointerDown={down} onPointerMove={move} onPointerUp={() => (drawing.current = false)} className="mt-1 h-32 w-full touch-none rounded-xl border border-line bg-white" />
        </div>
        <label className="block">Note (optional)<input name="note" className={field} maxLength={300} placeholder="e.g. Left with front desk" /></label>
        {err && <p role="alert" className="text-red-700 dark:text-red-300">{err}</p>}
        <button disabled={busy} className="w-full rounded-full bg-foreground px-5 py-3 font-semibold text-background disabled:opacity-50">{busy ? "Saving…" : "Delivered"}</button>
      </form>
      {missing ? (
        <div className="space-y-2 rounded-2xl border border-line bg-surface p-4 text-sm">
          <label className="block">Why couldn&apos;t you deliver?<input className={field} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Closed, no one there…" /></label>
          <button disabled={busy || !why.trim()} onClick={() => start(async () => { const r = await missStop(orderId, why); if (!r.ok) return setErr(r.error); router.push("/hq/delivery"); })} className="rounded-full border border-line px-4 py-2 font-semibold disabled:opacity-50">Save and move to next run</button>
        </div>
      ) : (
        <button onClick={() => setMissing(true)} className="text-sm font-semibold underline">Couldn&apos;t deliver</button>
      )}
    </div>
  );
}
