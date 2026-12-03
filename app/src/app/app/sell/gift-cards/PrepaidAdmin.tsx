"use client";

import { useViewerZone } from "@/lib/time/viewer";
import { StaffPageHeader } from "@/components/StaffPageHeader";
import Link from "next/link";
import { useState, useTransition } from "react";
import { money } from "@/lib/format";
import { GiftCardReader } from "@/components/GiftCardReader";
import { lastFour } from "@/lib/giftcards/card-input";
import { addGiftCardStock, savePackageTemplate, voidGiftCard } from "../actions";

type Card = { id: string; code: string; cardNumber: string | null; initialCents: number; balanceCents: number; recipient: string | null; buyer: string | null; status: string; expiresOn: string | null; createdAt: string };
type Tpl = { id: string; name: string; serviceId: string; visits: number; priceCents: number; expireMonths: number | null; active: boolean };
type Pkg = { id: string; clientId: string; client: string; name: string; used: number; total: number; expiresOn: string | null; createdAt: string };

const input = "w-full rounded-lg border border-line bg-background px-3 py-2 text-base";
const btn = "rounded-lg border border-line px-3 py-1.5 text-sm hover:bg-background disabled:opacity-50";
const fmtCode = (c: string) => c.replace(/(.{4})/, "$1-");

export default function PrepaidAdmin({ cards, templates, packages, services, can, tz }: { cards: Card[]; templates: Tpl[]; packages: Pkg[]; services: { id: string; name: string }[]; can: { templates: boolean; void: boolean }; tz: string }) {
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Tpl | null>(null);
  const view = useViewerZone(tz);
  const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { timeZone: view, month: "short", day: "numeric", year: "numeric" });
  const sold = cards.filter((c) => c.status !== "inactive");
  const stock = cards.filter((c) => c.status === "inactive");
  const needle = q.trim().toLowerCase().replace(/[-\s]/g, "");
  const shown = sold.filter((c) => !needle || `${c.code} ${c.cardNumber ?? ""} ${c.recipient ?? ""} ${c.buyer ?? ""}`.toLowerCase().includes(needle));
  const outstanding = cards.filter((c) => c.status === "active").reduce((n, c) => n + c.balanceCents, 0);
  const svcName = (id: string) => services.find((s) => s.id === id)?.name ?? "Service";

  return (
    <main className="mx-auto max-w-3xl space-y-5 px-4 py-4">
      <Link href="/app/sell" className="text-sm text-muted hover:underline">‹ Sell</Link>
      <StaffPageHeader title="Gift cards &amp; packages" />

      <section className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold">Gift cards</h2>
          <p className="text-sm text-muted">Unspent balances: {money(outstanding)}</p>
        </div>
        <input className={input} placeholder="Find by code, card number or name" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a gift card" />
        {!shown.length && <p className="text-sm text-muted">{sold.length ? "No matches." : "No gift cards sold yet. Sell one from Sell → Gift card."}</p>}
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
          {shown.slice(0, 100).map((c) => <CardRow key={c.id} c={c} canVoid={can.void} day={day} />)}
        </ul>
      </section>

      <CardStock stock={stock} canAdd={can.void} />

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Packages you sell</h2>
        <p className="text-sm text-muted">Prepaid visits for one service, used at checkout. For example “5 blowouts” for the price of 4.</p>
        {templates.map((t) => (
          <article key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface p-3">
            <span>
              <span className="font-semibold">{t.name}</span> <span className="text-sm text-muted">· {t.visits} × {svcName(t.serviceId)} · {money(t.priceCents)}{t.expireMonths ? ` · use within ${t.expireMonths} months` : ""}{t.active ? "" : " · not for sale"}</span>
            </span>
            {can.templates && <button className={btn} onClick={() => setEditing(t)}>Edit</button>}
          </article>
        ))}
        {can.templates && !editing && (
          <button className={btn} onClick={() => setEditing({ id: "", name: "", serviceId: services[0]?.id ?? "", visits: 5, priceCents: 0, expireMonths: 12, active: true })}>+ New package</button>
        )}
        {editing && <TemplateForm t={editing} services={services} onClose={() => setEditing(null)} />}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Clients&rsquo; packages</h2>
        {!packages.length && <p className="text-sm text-muted">None sold yet. Sell one from Sell → Package.</p>}
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
          {packages.map((p) => (
            <li key={p.id} className="flex flex-wrap justify-between gap-2 px-3 py-2 text-sm">
              <span>
                <Link href={`/app/clients/${p.clientId}`} className="font-medium underline">{p.client}</Link> · {p.name}
              </span>
              <span className="text-muted">
                {p.total - p.used} of {p.total} left · bought {day(p.createdAt)}{p.expiresOn ? ` · expires ${new Date(`${p.expiresOn}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" })}` : ""}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}

function CardRow({ c, canVoid, day }: { c: Card; canVoid: boolean; day: (iso: string) => string }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
      <span className="min-w-0">
        <span className="font-mono font-semibold tracking-wider">{c.cardNumber ? `Card ${lastFour(c.cardNumber)}` : fmtCode(c.code)}</span>{" "}
        <span className="text-sm text-muted">
          {c.recipient ? `for ${c.recipient} · ` : ""}
          {c.buyer ? `bought by ${c.buyer} · ` : ""}
          {day(c.createdAt)}
        </span>
      </span>
      <span className="flex items-center gap-2 text-sm">
        {c.status === "void" ? <span className="text-muted">Cancelled</span> : <span><strong>{money(c.balanceCents)}</strong> <span className="text-muted">of {money(c.initialCents)}</span></span>}
        {!c.cardNumber && <Link href={`/app/sell/gift-cards/${c.id}`} className={btn}>Print</Link>}
        {canVoid && c.status === "active" && (
          <button
            className={btn}
            disabled={pending}
            onClick={() => {
              if (!confirm(`Cancel gift card ${c.cardNumber ? `card ${lastFour(c.cardNumber)}` : fmtCode(c.code)}? Its ${money(c.balanceCents)} balance can't be used after this. Refund the buyer separately if needed.`)) return;
              start(async () => {
                const r = await voidGiftCard(c.id);
                if (!r.ok) setErr(r.error);
              });
            }}
          >
            Cancel
          </button>
        )}
        {err && <span role="alert" className="staff-error ">{err}</span>}
      </span>
    </li>
  );
}

function TemplateForm({ t, services, onClose }: { t: Tpl; services: { id: string; name: string }[]; onClose: () => void }) {
  const [name, setName] = useState(t.name);
  const [serviceId, setServiceId] = useState(t.serviceId);
  const [visits, setVisits] = useState(String(t.visits));
  const [price, setPrice] = useState(t.priceCents ? (t.priceCents / 100).toFixed(2) : "");
  const [expire, setExpire] = useState<string>(t.expireMonths ? String(t.expireMonths) : "");
  const [active, setActive] = useState(t.active);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <section className="space-y-3 rounded-xl border border-line bg-surface p-4">
      <h3 className="font-semibold">{t.id ? "Edit package" : "New package"}</h3>
      <label className="block text-sm font-medium">
        Name
        <input className={`${input} mt-1`} value={name} onChange={(e) => setName(e.target.value)} placeholder="5 blowouts" />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-medium">
          Service
          <select className={`${input} mt-1`} value={serviceId} onChange={(e) => setServiceId(e.target.value)}>
            {services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium">
          Visits included
          <input type="number" min={1} max={100} className={`${input} mt-1`} value={visits} onChange={(e) => setVisits(e.target.value)} />
        </label>
        <label className="text-sm font-medium">
          Price for the package
          <input type="number" inputMode="decimal" min={0} step="0.01" className={`${input} mt-1`} value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0.00" />
        </label>
        <label className="text-sm font-medium">
          Use within
          <select className={`${input} mt-1`} value={expire} onChange={(e) => setExpire(e.target.value)}>
            <option value="">No expiry</option>
            {[3, 6, 12, 24].map((m) => <option key={m} value={m}>{m} months</option>)}
          </select>
        </label>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> For sale
      </label>
      {error && <p role="alert" className="staff-error text-sm font-semibold">{error}</p>}
      <div className="flex gap-2">
        <button
          className="rounded-lg bg-foreground px-4 py-2 text-sm font-semibold text-background disabled:opacity-50"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await savePackageTemplate({ id: t.id || null, name, serviceId, visits: Number(visits), priceCents: Math.round(Number(price || "0") * 100), expireMonths: expire ? Number(expire) : null, active });
              if (r.ok) onClose();
              else setError(r.error);
            })
          }
        >
          {pending ? "Saving…" : "Save package"}
        </button>
        <button className={btn} onClick={onClose}>Cancel</button>
      </div>
    </section>
  );
}

/** The salon's printed cards (stripe, barcode or number) not sold yet. Selling one activates it. */
function CardStock({ stock, canAdd }: { stock: Card[]; canAdd: boolean }) {
  const [mode, setMode] = useState<"scan" | "range">("scan");
  const [range, setRange] = useState({ prefix: "", from: "", to: "" });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const add = (req: Parameters<typeof addGiftCardStock>[0]) =>
    start(async () => {
      const r = await addGiftCardStock(req);
      setMsg(r.ok ? { ok: true, text: r.added ? `Added ${r.added} card${r.added === 1 ? "" : "s"} to stock.${r.skipped ? ` ${r.skipped} already on file.` : ""}` : "That card is already on file." } : { ok: false, text: r.error });
    });
  return (
    <section className="space-y-3" aria-labelledby="card-stock">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="card-stock" className="text-lg font-semibold">Card stock</h2>
        <p className="text-sm text-muted">{stock.length} card{stock.length === 1 ? "" : "s"} ready to sell</p>
      </div>
      <p className="text-sm text-muted">
        Your own printed gift cards with a magnetic stripe, a barcode or a number. Add them here as they arrive. They have nothing on them until they&rsquo;re sold: selling one under Sell → Gift card → Physical card activates it with the amount paid.
      </p>
      {canAdd && (
        <div className="space-y-3 rounded-xl border border-line bg-surface p-3">
          <div className="flex gap-2 text-sm" role="tablist" aria-label="How to add cards">
            {([["scan", "Swipe or scan each"], ["range", "Numbered range"]] as const).map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={mode === k} onClick={() => setMode(k)} className={`rounded-full border px-3 py-1.5 ${mode === k ? "border-accent bg-accent text-on-accent" : "border-line"}`}>{l}</button>
            ))}
          </div>
          {mode === "scan" ? (
            <GiftCardReader label="Card" button="Add" busy={pending} onRead={(raw) => add({ scanned: [raw] })} />
          ) : (
            <div className="grid gap-2 sm:grid-cols-3">
              <label className="text-sm font-medium">
                Prefix (optional)
                <input className={`${input} mt-1 font-mono`} value={range.prefix} onChange={(e) => setRange({ ...range, prefix: e.target.value })} placeholder="INT" />
              </label>
              <label className="text-sm font-medium">
                First number
                <input inputMode="numeric" className={`${input} mt-1 font-mono`} value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value.replace(/\D/g, "") })} placeholder="0001" />
              </label>
              <label className="text-sm font-medium">
                Last number
                <input inputMode="numeric" className={`${input} mt-1 font-mono`} value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value.replace(/\D/g, "") })} placeholder="0250" />
              </label>
              <button type="button" className="rounded-lg bg-accent px-4 py-2 font-semibold text-on-accent disabled:opacity-50 sm:col-span-3" disabled={pending || !range.from || !range.to} onClick={() => add({ range })}>
                {pending ? "Adding…" : "Add these cards"}
              </button>
            </div>
          )}
          {msg && <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "text-sm" : "staff-error"}>{msg.text}</p>}
        </div>
      )}
      {stock.length > 0 && (
        <details className="rounded-xl border border-line bg-surface p-3 text-sm">
          <summary className="cursor-pointer font-medium">Cards in stock</summary>
          <ul className="mt-2 grid grid-cols-2 gap-1 font-mono sm:grid-cols-4">
            {stock.slice(0, 400).map((c) => <li key={c.id}>{c.cardNumber}</li>)}
          </ul>
        </details>
      )}
    </section>
  );
}
