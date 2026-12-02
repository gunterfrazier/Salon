"use client";

import Link from "next/link";
import { useId, useState, useTransition } from "react";
import { AI_TASKS, requiresService, type AiTask, type GenerateResult, type Review } from "@/lib/ai/tasks";
import { checkAiOpenings, generateAiDraft, reviewAiDraft, setAiPilot } from "./actions";

const panel = "space-y-3 rounded-2xl border border-line bg-surface p-4 sm:p-5";
const field = "mt-1 min-h-11 w-full rounded-xl border border-line bg-background px-3 py-2 text-base";
type Service = { id: string; name: string };

export function PilotControl({ businessId, enabled, disabled }: { businessId: string; enabled: boolean; disabled: boolean }) {
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  return (
    <div className="space-y-2">
      <button type="button" disabled={pending || disabled} className={enabled ? "staff-control" : "staff-primary"} onClick={() => {
        setError("");
        start(async () => {
          const result = await setAiPilot(businessId, !enabled);
          if (!result.ok) setError(result.error);
        });
      }}>{pending ? "Saving…" : enabled ? "Pause AI" : "Enable AI"}</button>
      {error && <p role="alert" className="staff-error">{error}</p>}
    </div>
  );
}

function ServiceField({ services, value, onChange }: { services: Service[]; value: string; onChange: (id: string) => void }) {
  const id = useId();
  return <div>
    <label className="block text-sm font-semibold" htmlFor={id}>Service</label>
    <select id={id} className={field} value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">{services.length ? "Choose a published service" : "No published services"}</option>
      {services.map((service) => <option key={service.id} value={service.id}>{service.name}</option>)}
    </select>
  </div>;
}

export function DraftForm({ businessId, tasks, services, handoffHref }: { businessId: string; tasks: AiTask[]; services: Service[]; handoffHref?: string }) {
  const [task, setTask] = useState(tasks[0]);
  const [service, setService] = useState("");
  const [result, setResult] = useState<GenerateResult | null>(null);
  const [copy, setCopy] = useState("");
  const [review, setReview] = useState<Review | null>(null);
  const [message, setMessage] = useState("");
  const [generating, generate] = useTransition();
  const [reviewing, saveReview] = useTransition();

  function resetOutput() {
    setResult(null);
    setReview(null);
    setMessage("");
  }

  return (
    <section className={panel} aria-labelledby="draft-heading">
      <h2 id="draft-heading" className="text-lg font-bold">Staff drafts</h2>
      <form className="space-y-3" onSubmit={(event) => {
        event.preventDefault();
        resetOutput();
        generate(async () => {
          const next = await generateAiDraft(businessId, task, service);
          setResult(next);
          setCopy(next.ok ? next.draft.text : "");
        });
      }}>
        <fieldset className="space-y-3" disabled={generating || reviewing}>
          <label className="block text-sm font-semibold">Draft type
            <select className={field} value={task} onChange={(event) => { setTask(event.target.value as AiTask); resetOutput(); }}>
              {tasks.map((key) => <option key={key} value={key}>{AI_TASKS[key].label}</option>)}
            </select>
          </label>
          {requiresService(task) && <ServiceField services={services} value={service} onChange={(id) => { setService(id); resetOutput(); }} />}
          <button type="submit" className="staff-primary" disabled={requiresService(task) && !service}>
            {generating ? "Generating…" : "Generate draft"}
          </button>
        </fieldset>
      </form>
      {generating && <p role="status" className="text-sm text-muted">Waiting for the draft…</p>}
      {result && !result.ok && <p role="alert" className="staff-error">{result.error}</p>}
      {result?.ok && (
        <div className="space-y-3 rounded-xl border border-line bg-background p-3">
          {result.draft.needsStaff ? (
            <>
              <p role="status" className="font-semibold">A staff member should take over.</p>
              {result.draft.reason && <p className="text-sm">{result.draft.reason}</p>}
              <Link href={handoffHref ?? (task === "daily" ? "/app/reports" : task === "campaign" ? "/app/marketing" : "/app/front-desk")} className="staff-control">Open staff tools</Link>
            </>
          ) : (
            <label className="block text-sm font-semibold">AI draft for review
              <textarea className={field} rows={7} value={copy} onChange={(event) => setCopy(event.target.value)} />
            </label>
          )}
          <div className="flex flex-wrap gap-2">
            {!result.draft.needsStaff && <button type="button" className="staff-control" disabled={!copy.trim() || review !== "reviewed"} onClick={async () => {
              try {
                await navigator.clipboard.writeText(copy);
                setMessage("Draft copied.");
              } catch {
                setMessage("Select the draft text to copy it manually.");
              }
            }}>Copy draft</button>}
            {!review && (["reviewed", "dismissed"] as const).map((value) => (
              <button type="button" key={value} className="staff-control" disabled={reviewing} onClick={() => {
                setMessage("");
                saveReview(async () => {
                  const saved = await reviewAiDraft(businessId, result.runId, value);
                  if (saved.ok) setReview(value);
                  else setMessage(saved.error);
                });
              }}>{value === "reviewed" ? "Mark reviewed" : "Dismiss draft"}</button>
            ))}
          </div>
          {review && <p role="status" className="text-sm text-muted">{review === "reviewed" ? "Review recorded." : "Draft dismissed."}</p>}
          {message && <p role="status" className="text-sm">{message}</p>}
        </div>
      )}
    </section>
  );
}

export function OpeningForm({ businessId, today, maxDate, services }: { businessId: string; today: string; maxDate: string; services: Service[] }) {
  const [date, setDate] = useState(today);
  const [service, setService] = useState("");
  const [pending, start] = useTransition();
  const [result, setResult] = useState<Awaited<ReturnType<typeof checkAiOpenings>> | null>(null);
  return (
    <section className={panel} aria-labelledby="openings-heading">
      <h2 id="openings-heading" className="text-lg font-bold">Live online openings</h2>
      <form onSubmit={(event) => {
        event.preventDefault();
        setResult(null);
        start(async () => setResult(await checkAiOpenings(businessId, date, service)));
      }}>
        <fieldset className="space-y-3" disabled={pending}>
          <ServiceField services={services} value={service} onChange={(id) => { setService(id); setResult(null); }} />
          <label className="block text-sm font-semibold">Date in the salon’s time zone
            <input className={field} type="date" required min={today} max={maxDate} value={date} onChange={(event) => { setDate(event.target.value); setResult(null); }} />
          </label>
          <button type="submit" className="staff-primary" disabled={!service || !date}>{pending ? "Checking…" : "Check openings"}</button>
        </fieldset>
      </form>
      {result && !result.ok && <p role="alert" className="staff-error">{result.error}</p>}
      {result?.ok && (
        <div className="space-y-2" role="status">
          {result.times.length ? (
            <ul className="flex flex-wrap gap-2 text-sm">{result.times.map((time) => <li key={time} className="rounded-lg border border-line px-2 py-1">{time}</li>)}</ul>
          ) : <p className="text-sm">No online openings for this service on that date.</p>}
          <p className="text-sm text-muted">{result.more ? "More times may be available. " : ""}Availability is rechecked when a guest books.</p>
          <Link href={result.href} className="staff-control">Open guest booking</Link>
        </div>
      )}
    </section>
  );
}
