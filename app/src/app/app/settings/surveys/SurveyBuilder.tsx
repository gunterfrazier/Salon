"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { BANK, SECTIONS, type CustomQuestion } from "@/lib/surveys/questions";
import { rewardText, type RewardKind, type SurveySettings } from "@/lib/surveys/settings";
import { saveSurveySettings } from "./actions";

type Item = { id: string; name: string; cents: number };
const field = "mt-1 w-full rounded-xl border border-line bg-background px-3 py-2";
const card = "space-y-3 rounded-2xl border border-line bg-surface p-4";
const dollars = (c: number) => (c / 100).toFixed(c % 100 ? 2 : 0);

function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className={`relative h-7 w-12 shrink-0 rounded-full transition ${on ? "bg-foreground" : "bg-line"}`}>
      <span className={`absolute top-1 size-5 rounded-full bg-background transition-all ${on ? "left-6" : "left-1"}`} />
    </button>
  );
}

export default function SurveyBuilder({ initial, services, products, salon }: { initial: SurveySettings; services: (Item & { addOn: boolean })[]; products: Item[]; salon: string }) {
  const [s, setS] = useState(initial);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const [svcFilter, setSvcFilter] = useState("");
  const up = (f: (d: SurveySettings) => void) => setS((x) => { const d = structuredClone(x); f(d); return d; });
  const q = s.questions;
  const isOn = (k: string, offByDefault?: boolean) => (offByDefault ? q.on.includes(k) : !q.off.includes(k));
  const toggleQ = (k: string, offByDefault?: boolean) => up((d) => {
    const list = offByDefault ? d.questions.on : d.questions.off;
    const i = list.indexOf(k);
    if (i >= 0) list.splice(i, 1);
    else list.push(k);
  });
  const shownServices = useMemo(() => services.filter((x) => x.name.toLowerCase().includes(svcFilter.toLowerCase())), [services, svcFilter]);
  const rw = s.reward;
  const rewardPreview = rewardText(rw, { service: services.find((x) => x.id === rw.serviceId)?.name, product: products.find((x) => x.id === rw.productId)?.name });

  const save = () => start(async () => {
    const r = await saveSurveySettings(s);
    setMsg(r.ok ? { ok: true, text: "Saved." } : { ok: false, text: r.error });
  });

  return (
    <div className="space-y-5 pb-24">
      <section className={`${card} flex items-center justify-between gap-3`}>
        <div>
          <h2 className="font-semibold">Send client surveys</h2>
          <p className="text-sm text-muted">{s.enabled ? "On. Visits that fit your rules get a survey after checkout." : "Off. No surveys are sent, and the front desk can't share one."}</p>
        </div>
        <Switch label="Send client surveys" on={s.enabled} onChange={(v) => up((d) => void (d.enabled = v))} />
      </section>

      <section className={card}>
        <h2 className="font-semibold">Who gets it</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          {(["every", "match"] as const).map((k) => (
            <label key={k} className={`flex cursor-pointer items-start gap-2 rounded-xl border p-3 text-sm ${s.rules.send === k ? "border-foreground" : "border-line"}`}>
              <input type="radio" name="send" className="mt-1" checked={s.rules.send === k} onChange={() => up((d) => void (d.rules.send = k))} />
              <span><strong>{k === "every" ? "After every visit" : "Only some visits"}</strong><span className="block text-muted">{k === "every" ? "Every checked-out visit, within the limits below." : "Pick the services and kinds of clients."}</span></span>
            </label>
          ))}
        </div>
        {s.rules.send === "match" && (
          <div className="space-y-3 rounded-xl bg-background p-3">
            <fieldset className="text-sm">
              <legend className="font-semibold">Clients who…</legend>
              <div className="mt-2 grid gap-2 sm:grid-cols-3">
                {([["newClients", "Are new (first visit)"], ["rebooked", "Booked their next visit"], ["notRebooked", "Haven't booked again"]] as const).map(([k, l]) => (
                  <label key={k} className="flex items-center gap-2"><input type="checkbox" checked={s.rules[k]} onChange={(e) => up((d) => void (d.rules[k] = e.target.checked))} />{l}</label>
                ))}
              </div>
              <p className="mt-1 text-xs text-muted">Any one of these is enough. Leave all unchecked for every client.</p>
            </fieldset>
            <fieldset className="text-sm">
              <legend className="font-semibold">…and had any of these services</legend>
              <input className={`${field} text-sm`} placeholder="Find a service" value={svcFilter} onChange={(e) => setSvcFilter(e.target.value)} />
              <div className="mt-2 max-h-56 space-y-1 overflow-y-auto">
                {shownServices.map((x) => (
                  <label key={x.id} className="flex items-center gap-2"><input type="checkbox" checked={s.rules.serviceIds.includes(x.id)} onChange={(e) => up((d) => void (d.rules.serviceIds = e.target.checked ? [...d.rules.serviceIds, x.id] : d.rules.serviceIds.filter((i) => i !== x.id)))} />{x.name}</label>
                ))}
              </div>
              <p className="mt-1 text-xs text-muted">{s.rules.serviceIds.length ? `${s.rules.serviceIds.length} picked.` : "None picked: any service."}</p>
            </fieldset>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-sm">Send it<span className="mt-1 flex items-center gap-2"><input type="number" min={0} max={72} className={`${field} mt-0 w-20`} value={s.afterHours} onChange={(e) => up((d) => void (d.afterHours = Number(e.target.value)))} />hours after checkout</span></label>
          <label className="text-sm">Don&rsquo;t ask the same client again for<span className="mt-1 flex items-center gap-2"><input type="number" min={0} max={365} className={`${field} mt-0 w-20`} value={s.minDaysBetween} onChange={(e) => up((d) => void (d.minDaysBetween = Number(e.target.value)))} />days</span></label>
          <label className="text-sm">The link works for<span className="mt-1 flex items-center gap-2"><input type="number" min={1} max={60} className={`${field} mt-0 w-20`} value={s.expireDays} onChange={(e) => up((d) => void (d.expireDays = Number(e.target.value)))} />days</span></label>
        </div>
        <fieldset className="text-sm">
          <legend>Send by</legend>
          <div className="mt-1 flex gap-4">
            {(["sms", "email"] as const).map((c) => (
              <label key={c} className="flex items-center gap-2"><input type="checkbox" checked={s.channels.includes(c)} onChange={(e) => up((d) => void (d.channels = e.target.checked ? [...new Set([...d.channels, c])] : d.channels.filter((x) => x !== c)))} />{c === "sms" ? "Text" : "Email"}</label>
            ))}
          </div>
        </fieldset>
        <p className="text-xs text-muted">Visits that get a survey skip the separate &ldquo;rate your visit&rdquo; text; the survey&rsquo;s thank-you page offers the review link instead. The front desk can also share any finished visit&rsquo;s survey as a link, QR code or text. The message wording is under <Link className="underline" href="/app/settings/notifications">Messages</Link> (Client survey).</p>
      </section>

      <section className={card}>
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">Thank-you reward</h2>
            <p className="text-sm text-muted">{rw.enabled ? `Clients who finish get ${rewardPreview}.` : "Optional. A thank-you for finishing the survey."}</p>
          </div>
          <Switch label="Offer a thank-you reward" on={rw.enabled} onChange={(v) => up((d) => void (d.reward.enabled = v))} />
        </div>
        {rw.enabled && (
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-sm sm:col-span-1">Reward
              <select className={field} value={rw.kind} onChange={(e) => up((d) => {
                const k = e.target.value as RewardKind;
                d.reward.kind = k;
                d.reward.value = k === "percent" ? 10 : k === "amount" || k === "giftcard" ? 1000 : 0;
              })}>
                <option value="percent">% off their next visit</option>
                <option value="amount">$ off their next visit</option>
                <option value="service">A free add-on service</option>
                <option value="product">A free retail product</option>
                <option value="giftcard">Gift card credit</option>
              </select>
            </label>
            {rw.kind === "percent" && <label className="text-sm">Percent off<input type="number" min={1} max={100} className={field} value={rw.value} onChange={(e) => up((d) => void (d.reward.value = Number(e.target.value)))} /></label>}
            {(rw.kind === "amount" || rw.kind === "giftcard") && <label className="text-sm">Amount ($)<input type="number" min={1} max={500} step="0.01" className={field} value={dollars(rw.value)} onChange={(e) => up((d) => void (d.reward.value = Math.round(Number(e.target.value) * 100)))} /></label>}
            {rw.kind === "service" && (
              <label className="text-sm">Service
                <select className={field} value={rw.serviceId ?? ""} onChange={(e) => up((d) => void (d.reward.serviceId = e.target.value || null))}>
                  <option value="">Pick…</option>
                  {[...services].sort((a, b) => Number(b.addOn) - Number(a.addOn)).map((x) => <option key={x.id} value={x.id}>{x.name}{x.addOn ? " (add-on)" : ""} · ${dollars(x.cents)}</option>)}
                </select>
              </label>
            )}
            {rw.kind === "product" && (
              <label className="text-sm">Product
                <select className={field} value={rw.productId ?? ""} onChange={(e) => up((d) => void (d.reward.productId = e.target.value || null))}>
                  <option value="">Pick…</option>
                  {products.map((x) => <option key={x.id} value={x.id}>{x.name} · ${dollars(x.cents)}</option>)}
                </select>
              </label>
            )}
            <label className="text-sm">Good for<span className="mt-1 flex items-center gap-2"><input type="number" min={7} max={365} className={`${field} mt-0 w-20`} value={rw.expireDays} onChange={(e) => up((d) => void (d.reward.expireDays = Number(e.target.value)))} />days</span></label>
            <p className="text-xs text-muted sm:col-span-3">Everyone who finishes gets the same reward, whatever they answer. That keeps answers honest and follows the rules on paid reviews. Rewards are used at checkout like loyalty rewards; gift card credit goes on a gift card in the client&rsquo;s name.</p>
          </div>
        )}
      </section>

      <section className={card}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">Questions</h2>
          <Link href="/app/settings/surveys/preview" className="text-sm font-semibold underline">Preview the survey</Link>
        </div>
        <label className="block text-sm">A note at the top (optional)
          <textarea rows={2} maxLength={300} className={field} placeholder={`Thank you for choosing ${salon}! Your answers go straight to our owner.`} value={q.welcome} onChange={(e) => up((d) => void (d.questions.welcome = e.target.value))} />
        </label>
        {SECTIONS.map((sec) => (
          <div key={sec.key} className="space-y-1.5">
            <h3 className="pt-2 text-sm font-semibold">{sec.title}{sec.key === "app" && <span className="ml-2 rounded-full bg-background px-2 py-0.5 text-xs font-normal text-muted">Goes to Chairvana · always asked</span>}</h3>
            <ul className="divide-y divide-line rounded-xl border border-line">
              {BANK.filter((b) => b.section === sec.key).map((b) => (
                <li key={b.key} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <span>{b.label.replace(/\{stylist\}/g, "[stylist]").replace(/\{salon\}/g, salon).replace(/\{services\}/g, "[services]")}{b.quietOnly && <span className="block text-xs text-muted">Only for quiet visits</span>}{b.onlineOnly && <span className="block text-xs text-muted">Only when they booked online</span>}</span>
                  {b.locked ? <span className="shrink-0 text-xs text-muted">{b.required ? "Required" : "Always"}</span> : <Switch label={b.label} on={isOn(b.key, b.offByDefault)} onChange={() => toggleQ(b.key, b.offByDefault)} />}
                </li>
              ))}
              {q.custom.filter((c) => c.section === sec.key).map((c) => <CustomRow key={c.id} c={c} onChange={(n) => up((d) => void (d.questions.custom = d.questions.custom.map((x) => (x.id === c.id ? n : x))))} onRemove={() => up((d) => void (d.questions.custom = d.questions.custom.filter((x) => x.id !== c.id)))} />)}
            </ul>
            {sec.key !== "app" && q.custom.length < 12 && (
              <button type="button" onClick={() => up((d) => void d.questions.custom.push({ id: `c${Date.now().toString(36).slice(-6)}`, section: sec.key as CustomQuestion["section"], type: "rating", label: "" }))} className="text-sm font-semibold underline">Add your own question</button>
            )}
          </div>
        ))}
        <p className="text-xs text-muted">Stylist questions feed each stylist&rsquo;s evaluations. Stylists see their own answers without client names; owners and managers see names so they can follow up.</p>
      </section>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-background/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center gap-3">
          <button disabled={busy} onClick={save} className="rounded-full bg-foreground px-6 py-2.5 text-sm font-semibold text-background disabled:opacity-50">{busy ? "Saving…" : "Save"}</button>
          {msg && <p role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}>{msg.text}</p>}
        </div>
      </div>
    </div>
  );
}

function CustomRow({ c, onChange, onRemove }: { c: CustomQuestion; onChange: (c: CustomQuestion) => void; onRemove: () => void }) {
  return (
    <li className="space-y-2 bg-background/50 px-3 py-2 text-sm">
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-48 flex-1">Your question<input className={field} maxLength={160} value={c.label} placeholder="e.g. How was your scalp massage?" onChange={(e) => onChange({ ...c, label: e.target.value })} /></label>
        <label>Answer type
          <select className={field} value={c.type} onChange={(e) => onChange({ ...c, type: e.target.value as CustomQuestion["type"], options: e.target.value === "choice" ? (c.options?.length ? c.options : ["", ""]) : undefined })}>
            <option value="rating">1–5 rating</option>
            <option value="yesno">Yes or no</option>
            <option value="choice">Pick one</option>
            <option value="text">Write in</option>
          </select>
        </label>
        <button type="button" onClick={onRemove} className="rounded-full border border-line px-3 py-2 font-semibold">Remove</button>
      </div>
      {c.type === "choice" && (
        <div className="space-y-1">
          {(c.options ?? []).map((o, i) => <input key={i} aria-label={`Answer ${i + 1}`} className={`${field} mt-0`} maxLength={60} value={o} placeholder={`Answer ${i + 1}`} onChange={(e) => onChange({ ...c, options: (c.options ?? []).map((x, j) => (j === i ? e.target.value : x)) })} />)}
          {(c.options?.length ?? 0) < 8 && <button type="button" className="text-xs font-semibold underline" onClick={() => onChange({ ...c, options: [...(c.options ?? []), ""] })}>Add an answer</button>}
        </div>
      )}
    </li>
  );
}
