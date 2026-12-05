"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveBrand, saveVendor } from "../actions";

type Brand = { id: string | null; name: string; house: boolean; vendorId: string; about: string; minOrder: string; licensedOnly: boolean; active: boolean; products?: number };
type Vendor = { id: string | null; name: string; contactName: string; email: string; phone: string; terms: string; leadDays: string; dropShips: boolean; notes: string; active: boolean };
const field = "mt-1 w-full rounded-xl border border-line bg-background px-3 py-2";

export default function BrandsEditor({ brands, vendors, canEdit }: { brands: Brand[]; vendors: Vendor[]; canEdit: boolean }) {
  const router = useRouter();
  const [b, setB] = useState<Brand | null>(null);
  const [v, setV] = useState<Vendor | null>(null);
  const [err, setErr] = useState("");
  const [busy, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done: () => void) => start(async () => { setErr(""); const r = await fn(); if (!r.ok) return setErr(r.error ?? "Something went wrong."); done(); router.refresh(); });
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="space-y-3">
        <div className="flex items-center justify-between"><h2 className="font-semibold">Brands</h2>{canEdit && !b && <button onClick={() => setB({ id: null, name: brands.some((x) => x.house) ? "" : "Hairvana", house: !brands.some((x) => x.house), vendorId: "", about: "", minOrder: "", licensedOnly: false, active: true })} className="rounded-full border border-line px-3 py-1.5 text-sm font-semibold">New brand</button>}</div>
        {b && (
          <div className="space-y-2 rounded-2xl border border-line bg-surface p-4 text-sm">
            <label className="block">Name<input className={field} maxLength={80} value={b.name} onChange={(e) => setB({ ...b, name: e.target.value })} /></label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={b.house} onChange={(e) => setB({ ...b, house: e.target.checked })} />Our own brand (Hairvana private label)</label>
            <label className="block">Supplied by<select className={field} value={b.vendorId} onChange={(e) => setB({ ...b, vendorId: e.target.value })}><option value="">—</option>{vendors.map((x) => <option key={x.id!} value={x.id!}>{x.name}</option>)}</select></label>
            <label className="block">Minimum order for salons ($, optional)<input className={field} inputMode="decimal" value={b.minOrder} onChange={(e) => setB({ ...b, minOrder: e.target.value })} /></label>
            <label className="block">About the brand<textarea className={field} rows={3} maxLength={2000} value={b.about} onChange={(e) => setB({ ...b, about: e.target.value })} /></label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={b.licensedOnly} onChange={(e) => setB({ ...b, licensedOnly: e.target.checked })} />Sell only to licensed salons</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={b.active} onChange={(e) => setB({ ...b, active: e.target.checked })} />Active</label>
            {err && <p role="alert" className="text-red-700 dark:text-red-300">{err}</p>}
            <div className="flex gap-2"><button disabled={busy} onClick={() => run(() => saveBrand(b.id, b), () => setB(null))} className="rounded-full bg-foreground px-4 py-2 font-semibold text-background">Save</button><button onClick={() => setB(null)} className="rounded-full border border-line px-4 py-2 font-semibold">Cancel</button></div>
          </div>
        )}
        <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
          {brands.map((x) => (
            <li key={x.id!} className={`flex items-center justify-between gap-2 p-3 text-sm ${x.active ? "" : "opacity-60"}`}>
              <span><span className="font-semibold">{x.name}</span>{x.house && <span className="ml-2 rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-semibold">Our brand</span>}<span className="block text-xs text-muted">{x.products ?? 0} products · {vendors.find((y) => y.id === x.vendorId)?.name ?? "no vendor"}{x.licensedOnly ? " · licensed salons only" : ""}</span></span>
              {canEdit && <button className="underline" onClick={() => setB(x)}>Edit</button>}
            </li>
          ))}
          {!brands.length && <li className="p-3 text-sm text-muted">No brands yet. Start with Hairvana.</li>}
        </ul>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between"><h2 className="font-semibold">Vendors</h2>{canEdit && !v && <button onClick={() => setV({ id: null, name: "", contactName: "", email: "", phone: "", terms: "", leadDays: "7", dropShips: false, notes: "", active: true })} className="rounded-full border border-line px-3 py-1.5 text-sm font-semibold">New vendor</button>}</div>
        {v && (
          <div className="space-y-2 rounded-2xl border border-line bg-surface p-4 text-sm">
            <label className="block">Company<input className={field} maxLength={120} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></label>
            <div className="grid gap-2 sm:grid-cols-2">
              <label>Contact<input className={field} value={v.contactName} onChange={(e) => setV({ ...v, contactName: e.target.value })} /></label>
              <label>Phone<input className={field} value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} /></label>
              <label className="sm:col-span-2">Email for orders<input type="email" className={field} value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} /></label>
              <label>Payment terms<input className={field} value={v.terms} onChange={(e) => setV({ ...v, terms: e.target.value })} placeholder="Net 30" /></label>
              <label>Lead time (days)<input className={field} inputMode="numeric" value={v.leadDays} onChange={(e) => setV({ ...v, leadDays: e.target.value })} /></label>
            </div>
            <label className="flex items-center gap-2"><input type="checkbox" checked={v.dropShips} onChange={(e) => setV({ ...v, dropShips: e.target.checked })} />Ships straight to salons and clients (drop-ship)</label>
            <label className="block">Notes<textarea className={field} rows={2} value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} /></label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={v.active} onChange={(e) => setV({ ...v, active: e.target.checked })} />Active</label>
            {err && <p role="alert" className="text-red-700 dark:text-red-300">{err}</p>}
            <div className="flex gap-2"><button disabled={busy} onClick={() => run(() => saveVendor(v.id, v), () => setV(null))} className="rounded-full bg-foreground px-4 py-2 font-semibold text-background">Save</button><button onClick={() => setV(null)} className="rounded-full border border-line px-4 py-2 font-semibold">Cancel</button></div>
          </div>
        )}
        <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
          {vendors.map((x) => (
            <li key={x.id!} className={`flex items-center justify-between gap-2 p-3 text-sm ${x.active ? "" : "opacity-60"}`}>
              <span><span className="font-semibold">{x.name}</span><span className="block text-xs text-muted">{[x.contactName, x.email, x.phone].filter(Boolean).join(" · ") || "No contact"} · {x.leadDays}-day lead{x.dropShips ? " · drop-ships" : ""}</span></span>
              {canEdit && <button className="underline" onClick={() => setV(x)}>Edit</button>}
            </li>
          ))}
          {!vendors.length && <li className="p-3 text-sm text-muted">No vendors yet.</li>}
        </ul>
      </section>
    </div>
  );
}
