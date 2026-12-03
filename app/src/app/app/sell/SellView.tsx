"use client";

import { StaffPageHeader } from "@/components/StaffPageHeader";
import Link from "next/link";
import { useState, useTransition } from "react";
import BarcodeScanner from "@/app/app/inventory/BarcodeScanner";
import { useHardwareScanner } from "@/components/useHardwareScanner";
import { useScannerMode } from "@/components/useScannerMode";
import { money } from "@/lib/format";
import { quickSale } from "./actions";
import { lookupGiftCard } from "../calendar/actions";
import { GiftCardSaleForm, PackageSaleForm, type SellTemplate } from "./PrepaidSale";

interface P {
  id: string;
  label: string;
  priceCents: number | null;
  onHand: number;
  barcode: string | null;
  retail: boolean;
}
interface Line {
  productId: string;
  qty: number;
  price: string;
}

const input = "rounded-lg border border-line bg-background px-3 py-2 text-base";
const toCents = (s: string) => (s.trim() === "" ? NaN : Math.round(Number(s) * 100));

function Frame({ embedded, children }: { embedded: boolean; children: React.ReactNode }) {
  return embedded ? <div className="space-y-4">{children}</div> : <main className="mx-auto max-w-2xl space-y-4 px-4 py-4">{children}</main>;
}

/** Quick retail sale: pick or scan products, optional client, payment method. */
export default function SellView({ products, clients, methods, templates = [], embedded = false }: { products: P[]; clients: { id: string; name: string; phone: string | null }[]; methods: { key: string; label: string }[]; templates?: SellTemplate[]; /** Inside another page (the Front desk): no page header or outer frame. */ embedded?: boolean }) {
  const [mode, setMode] = useState<"products" | "gift" | "package">("products");
  const [giftCode, setGiftCode] = useState("");
  const [gift, setGift] = useState<{ id: string; code: string; balanceCents: number } | null>(null);
  const [giftMsg, setGiftMsg] = useState<string | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [search, setSearch] = useState("");
  const [clientQ, setClientQ] = useState("");
  const [client, setClient] = useState<{ id: string; name: string } | null>(null);
  const [method, setMethod] = useState(methods[0]?.key ?? "cash");
  const [reference, setReference] = useState("");
  const [scan, setScan] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; saleId?: string } | null>(null);
  const [saving, start] = useTransition();

  const add = (p: P) => {
    setMsg(null);
    setLines((ls) => {
      const hit = ls.find((l) => l.productId === p.id);
      if (hit) return ls.map((l) => (l === hit ? { ...l, qty: l.qty + 1 } : l));
      return [...ls, { productId: p.id, qty: 1, price: p.priceCents === null ? "" : (p.priceCents / 100).toFixed(2) }];
    });
    setSearch("");
  };
  const scanned = (code: string) => {
    const p = products.find((x) => x.barcode === code);
    if (p) { setMode("products"); add(p); }
    else setMsg({ ok: false, text: `No product with barcode ${code}. Add it in Inventory first.` });
  };
  // A wired or Bluetooth scanner works without tapping anything.
  useHardwareScanner(scanned);
  const scannerMode = useScannerMode();
  const total = lines.reduce((n, l) => n + l.qty * toCents(l.price || "0"), 0);
  const giftCents = gift && Number.isFinite(total) ? Math.min(gift.balanceCents, total) : 0;
  const valid = lines.length > 0 && lines.every((l) => l.qty > 0 && Number.isFinite(toCents(l.price)));
  const matches = search.trim() ? products.filter((p) => p.label.toLowerCase().includes(search.toLowerCase())).slice(0, 8) : [];
  const clientMatches = clientQ.trim() && !client ? clients.filter((c) => `${c.name} ${c.phone ?? ""}`.toLowerCase().includes(clientQ.toLowerCase())).slice(0, 6) : [];

  const save = () =>
    start(async () => {
      const r = await quickSale({ clientId: client?.id ?? null, items: lines.map((l) => ({ productId: l.productId, qty: l.qty, priceCents: toCents(l.price) })), method, reference, gift: gift && giftCents > 0 ? { cardId: gift.id, cents: giftCents } : null });
      if (!r.ok) return setMsg({ ok: false, text: r.error });
      setMsg({ ok: true, text: `Sale recorded: ${money(total)}.`, saleId: r.saleId });
      setLines([]);
      setClient(null);
      setClientQ("");
      setReference("");
      setGift(null);
      setGiftCode("");
    });

  return (
    <Frame embedded={embedded}>
      {!embedded && <StaffPageHeader title="Sell" description="Sell retail, gift cards and packages outside an appointment." />}
      <div className="staff-filter">
        <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Sale type">
          {(
            [
              ["products", "Products"],
              ["gift", "Gift card"],
              ["package", "Package"],
            ] as const
          ).map(([k, label]) => (
            <button key={k} role="tab" aria-selected={mode === k} onClick={() => setMode(k)} className={`rounded-full border px-4 py-1.5 text-sm ${mode === k ? "border-accent bg-accent text-on-accent" : "border-line"}`}>
              {label}
            </button>
          ))}
          <Link href="/app/sell/orders" className="ml-auto text-sm underline">Online orders</Link>
          <Link href="/app/sell/gift-cards" className="text-sm underline">Gift cards &amp; packages</Link>
        </div>
      </div>

      {mode === "gift" && <GiftCardSaleForm clients={clients} methods={methods} />}
      {mode === "package" && <PackageSaleForm clients={clients} methods={methods} templates={templates} />}
      {mode === "products" && (
      <>

      {msg?.ok && (
        <p role="status" className="rounded-xl border border-line bg-surface p-3 text-sm">
          {msg.text}{" "}
          {msg.saleId && (
            <Link className="underline" href={`/app/receipt?sale=${msg.saleId}`}>
              Print receipt
            </Link>
          )}
        </p>
      )}

      {products.length === 0 ? (
        <p className="rounded-xl border border-line bg-surface p-4 text-sm">
          No retail products yet. Add them in <Link href="/app/inventory" className="underline">Inventory</Link> with a retail price.
        </p>
      ) : (
        <section className="space-y-2 rounded-xl border border-line bg-surface p-4">
          <div className="flex gap-2">
            <input className={`${input} min-w-0 flex-1`} placeholder="Find or scan a product…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Find or scan a product" data-scan-ok />
            <button type="button" className="rounded-lg border border-line px-3 py-2 text-sm" onClick={() => (scannerMode === "hardware" ? setMsg({ ok: true, text: "Scanner ready: scan a barcode. (Camera scanning is set up under Printers & scanners.)" }) : setScan(true))}>{scannerMode === "hardware" ? "Scanner ready" : "Scan"}</button>
          </div>
          {matches.length > 0 && (
            <ul className="rounded-lg border border-line">
              {matches.map((p) => (
                <li key={p.id}>
                  <button type="button" className="flex w-full justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-background" onClick={() => add(p)}>
                    <span>{p.label}</span>
                    <span className="text-muted">{p.priceCents !== null ? money(p.priceCents) : "no price"} · {p.onHand} in stock</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {lines.length > 0 && (
        <>
        <section aria-label="Cart" className="space-y-2 rounded-2xl border border-line bg-surface p-4">
          <h2 className="text-lg font-bold">Cart</h2>
          {lines.map((l, i) => {
            const p = products.find((x) => x.id === l.productId)!;
            return (
              <div key={l.productId} className="flex flex-wrap items-center gap-2 border-t border-line pt-2 text-sm">
                <span className="min-w-0 basis-full font-medium sm:basis-0 sm:flex-1">{p.label}</span>
                <button type="button" className="rounded-lg border border-line px-3 py-1" aria-label="One less" onClick={() => setLines(lines.map((x, j) => (j === i ? { ...x, qty: Math.max(1, x.qty - 1) } : x)))}>−</button>
                <span className="w-6 text-center tabular-nums" aria-label="Quantity">{l.qty}</span>
                <button type="button" className="rounded-lg border border-line px-3 py-1" aria-label="One more" onClick={() => setLines(lines.map((x, j) => (j === i ? { ...x, qty: x.qty + 1 } : x)))}>+</button>
                <label className="flex items-center gap-1">$<input type="number" inputMode="decimal" step="0.01" min={0} className="w-24 rounded-lg border border-line bg-background px-2 py-1 text-right" value={l.price} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} aria-label="Price each" /></label>
                <button type="button" className="text-xs underline" onClick={() => setLines(lines.filter((_, j) => j !== i))}>Remove</button>
              </div>
            );
          })}
        </section>

        <section aria-label="Payment" className="space-y-3 rounded-2xl border border-line bg-surface p-4">
          <h2 className="text-lg font-bold">Payment</h2>
          <dl className="rounded-xl bg-background p-3 text-sm">
            <div className="flex justify-between gap-2"><dt>Cart total</dt><dd>{Number.isFinite(total) ? money(total) : "—"}</dd></div>
            {giftCents > 0 && <div className="mt-1 flex justify-between gap-2"><dt>Gift card</dt><dd>−{money(giftCents)}</dd></div>}
            <div className="mt-2 flex justify-between gap-2 border-t border-line pt-2 font-bold"><dt>Due now</dt><dd>{Number.isFinite(total) ? money(total - giftCents) : "—"}</dd></div>
          </dl>
          <div>
            <label className="text-sm font-semibold" htmlFor="sale-client">Client (optional)</label>
            {client ? (
              <p className="mt-1 text-sm">
                {client.name}{" "}
                <button type="button" className="underline" onClick={() => setClient(null)}>Change</button>
              </p>
            ) : (
              <>
                <input id="sale-client" className={`${input} mt-1 w-full`} placeholder="Walk-in, or search by name or phone" value={clientQ} onChange={(e) => setClientQ(e.target.value)} />
                {clientMatches.length > 0 && (
                  <ul className="mt-1 rounded-lg border border-line">
                    {clientMatches.map((c) => (
                      <li key={c.id}>
                        <button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-background" onClick={() => setClient({ id: c.id, name: c.name })}>
                          {c.name} <span className="text-muted">{c.phone ?? ""}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
          <div className="text-sm">
            {gift ? (
              <p>
                Gift card {gift.code}: <strong>{money(giftCents)}</strong> of {money(gift.balanceCents)}{" "}
                <button type="button" className="underline" onClick={() => setGift(null)}>Remove</button>
              </p>
            ) : (
              <div className="flex gap-2">
                <input className={`${input} min-w-0 flex-1`} placeholder="Gift card: code, swipe or scan (optional)" value={giftCode} onChange={(e) => setGiftCode(e.target.value)} aria-label="Gift card code or card number" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); (e.currentTarget.nextElementSibling as HTMLButtonElement | null)?.click(); } }} autoComplete="off" spellCheck={false} />
                <button
                  type="button"
                  className="rounded-lg border border-line px-3 py-2 text-sm disabled:opacity-50"
                  disabled={giftCode.trim().length < 4}
                  onClick={async () => {
                    setGiftMsg(null);
                    const r = await lookupGiftCard(giftCode);
                    if (r.ok) setGift(r.card);
                    else setGiftMsg(r.error);
                  }}
                >
                  Apply
                </button>
              </div>
            )}
            {giftMsg && <p role="alert" className="staff-error mt-1">{giftMsg}</p>}
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <select className={input} value={method} onChange={(e) => setMethod(e.target.value)} aria-label="Payment method">
              {methods.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
            </select>
            <input className={input} placeholder="Reference (optional)" value={reference} onChange={(e) => setReference(e.target.value)} aria-label="Reference" />
          </div>
          {msg && !msg.ok && <p role="alert" className="staff-error text-sm font-semibold">{msg.text}</p>}
          {saving && <p role="status" className="text-sm text-muted">Recording payment…</p>}
          <button type="button" disabled={!valid || saving} onClick={save} className="staff-primary w-full">
            {saving ? "Recording payment…" : `Record ${Number.isFinite(total) ? money(total) : ""} sale`}
          </button>
        </section>
        </>
      )}

      </>
      )}

      {scan && (
        <BarcodeScanner
          onClose={() => setScan(false)}
          onCode={(code) => {
            setScan(false);
            scanned(code);
          }}
        />
      )}
      {msg && !msg.ok && lines.length === 0 && <p role="alert" className="staff-error text-sm font-semibold">{msg.text}</p>}
    </Frame>
  );
}
