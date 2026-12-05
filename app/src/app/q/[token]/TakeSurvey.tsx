"use client";

import { useState, useTransition } from "react";
import { NA, RATING_LABELS, type Answer, type Answers, type Question, type SectionKey } from "@/lib/surveys/questions";
import { saveProgress, submitSurvey } from "./actions";

type Section = { key: SectionKey; title: string; intro: string };

const pill = (on: boolean) => `rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${on ? "border-foreground bg-foreground text-background" : "border-line bg-background hover:border-foreground/40"}`;

/** One section per screen; answers are saved at each step. */
export default function TakeSurvey(p: {
  token: string; firstName: string; welcome: string; reward: string; services: string; stylist: string;
  sections: Section[]; questions: Question[]; saved: Answers; reviewToken: string | null;
  /** The salon previewing its survey: nothing is saved. */
  preview?: boolean;
}) {
  const [step, setStep] = useState(0);
  const [a, setA] = useState<Answers>(p.saved);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [given, setGiven] = useState<{ label: string; code?: string; expiresOn?: string } | null>(null);
  const [busy, start] = useTransition();
  const sec = p.sections[step];
  const qs = p.questions.filter((q) => q.section === sec.key);
  const last = step === p.sections.length - 1;
  const set = (k: string, v: Answer) => setA((x) => {
    const n = { ...x };
    if (v === null || v === undefined || v === "") delete n[k];
    else n[k] = v;
    return n;
  });
  // The app section: online-only questions show when they booked online.
  const shown = qs.filter((q) => !q.onlineOnly || a.a_how === "Online or in the app");

  const next = () => {
    const missing = shown.filter((q) => q.required && (a[q.key] === undefined || a[q.key] === null));
    if (missing.length) {
      setError(missing.length === 1 ? "Please answer the question marked required." : "Please answer the questions marked required.");
      document.getElementById(`q-${missing[0].key}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setError("");
    start(async () => {
      if (p.preview) {
        if (last) setDone(true);
        else setStep(step + 1);
      } else if (last) {
        const r = await submitSurvey(p.token, a);
        if (!r.ok) return setError(r.error);
        setGiven(r.reward);
        setDone(true);
      } else {
        await saveProgress(p.token, a);
        setStep(step + 1);
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  };

  if (done) {
    return (
      <section className="mt-8 space-y-4 rounded-2xl border border-line bg-surface p-5 text-center">
        <h1 className="font-display text-3xl">Thank you{p.firstName ? `, ${p.firstName}` : ""}!</h1>
        <p>Your answers are in. They help {p.stylist || "the team"} and the salon get better.</p>
        {(given || (p.preview && p.reward)) && (
          <div className="rounded-xl bg-background p-3">
            <p className="font-semibold">Your thank-you: {given?.label ?? p.reward}</p>
            {given?.code && <p className="mt-1">Gift card code: <span className="font-mono text-lg font-semibold tracking-wider">{given.code}</span></p>}
            <p className="mt-1 text-sm text-muted">It&rsquo;s saved to your account at the salon{given?.expiresOn ? `, good through ${new Date(`${given.expiresOn}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" })}` : ""}. Just mention it at checkout.</p>
          </div>
        )}
        {p.reviewToken && <p className="text-sm text-muted">Want to share a public review too? <a className="font-semibold text-foreground underline" href={`/r/${p.reviewToken}`}>Rate your visit</a></p>}
      </section>
    );
  }

  return (
    <div className="mt-2 space-y-5">
      {step === 0 && (
        <header className="space-y-2 text-center">
          <h1 className="font-display text-3xl">Tell us about your visit</h1>
          <p className="text-sm text-muted">{p.services ? `Your ${p.services}${p.stylist ? ` with ${p.stylist}` : ""}. ` : ""}About 3 minutes. Skip anything that doesn&rsquo;t apply.</p>
          {p.welcome && <p className="rounded-xl bg-surface p-3 text-sm">{p.welcome}</p>}
          {p.reward && <p className="text-sm font-semibold">Finish it and get {p.reward}.</p>}
        </header>
      )}

      <div>
        <div className="flex justify-between text-xs text-muted"><span>{sec.title}</span><span>{step + 1} of {p.sections.length}</span></div>
        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-line" aria-hidden><div className="h-full rounded-full bg-foreground transition-all" style={{ width: `${((step + 1) / p.sections.length) * 100}%` }} /></div>
      </div>

      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-semibold">{sec.title}</h2>
          <p className="text-sm text-muted">{sec.intro}</p>
        </div>
        {shown.map((q) => <Ask key={q.key} q={q} value={a[q.key]} onChange={(v) => set(q.key, v)} />)}
      </section>

      {error && <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-300">{error}</p>}
      <div className="flex gap-2">
        {step > 0 && <button type="button" disabled={busy} onClick={() => { setError(""); setStep(step - 1); window.scrollTo({ top: 0 }); }} className="rounded-full border border-line px-5 py-3 font-semibold">Back</button>}
        <button type="button" disabled={busy} onClick={next} className="flex-1 rounded-full bg-foreground px-5 py-3 font-semibold text-background disabled:opacity-60">{busy ? "Saving…" : last ? "Send my answers" : "Next"}</button>
      </div>
    </div>
  );
}

function Ask({ q, value, onChange }: { q: Question; value: Answer | undefined; onChange: (v: Answer) => void }) {
  const title = (
    <legend className="float-left w-full font-semibold">
      {q.label}
      {q.required && <span className="ml-1 text-xs font-normal text-muted">(required)</span>}
      {q.help && <span className="block text-sm font-normal text-muted">{q.help}</span>}
    </legend>
  );
  const na = q.na && <button type="button" onClick={() => onChange(value === NA ? null : NA)} className={`mt-2 text-sm underline-offset-2 ${value === NA ? "font-semibold underline" : "text-muted hover:underline"}`}>{value === NA ? "✓ Doesn't apply" : "Doesn't apply"}</button>;
  return (
    <fieldset id={`q-${q.key}`} className="scroll-mt-24 rounded-2xl border border-line bg-surface p-4">
      {title}
      <div className="clear-both" />
      {q.type === "rating" && (
        <>
          <div role="radiogroup" className="mt-3 grid grid-cols-5 gap-1.5">
            {RATING_LABELS.map((l, i) => (
              <button key={l} type="button" role="radio" aria-checked={value === i + 1} onClick={() => onChange(value === i + 1 ? null : i + 1)} className={`${pill(value === i + 1)} flex flex-col items-center px-1`}>
                <span className="text-lg leading-none">{i + 1}</span>
                <span className="mt-1 text-[10px] font-medium leading-tight">{l}</span>
              </button>
            ))}
          </div>
          {na}
        </>
      )}
      {q.type === "nps" && (
        <>
          <div role="radiogroup" className="mt-3 grid grid-cols-6 gap-1.5 sm:grid-cols-11">
            {Array.from({ length: 11 }, (_, n) => (
              <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n}`} onClick={() => onChange(n)} className={`${pill(value === n)} px-0`}>{n}</button>
            ))}
          </div>
          <div className="mt-1 flex justify-between text-xs text-muted"><span>0 · Not likely</span><span>10 · Very likely</span></div>
        </>
      )}
      {q.type === "choice" && (
        <>
          <div role="radiogroup" className="mt-3 grid gap-1.5">
            {q.options?.map((o) => <button key={o} type="button" role="radio" aria-checked={value === o} onClick={() => onChange(value === o ? null : o)} className={`${pill(value === o)} text-left`}>{o}</button>)}
          </div>
          {na}
        </>
      )}
      {q.type === "yesno" && (
        <div role="radiogroup" className="mt-3 grid grid-cols-2 gap-1.5">
          {[true, false].map((b) => <button key={String(b)} type="button" role="radio" aria-checked={value === b} onClick={() => onChange(value === b ? null : b)} className={pill(value === b)}>{b ? "Yes" : "No"}</button>)}
        </div>
      )}
      {q.type === "text" && (
        <textarea aria-label={q.label} rows={3} maxLength={2000} value={typeof value === "string" ? value : ""} onChange={(e) => onChange(e.target.value)} className="mt-3 w-full rounded-xl border border-line bg-background px-3 py-2" placeholder="Optional" />
      )}
    </fieldset>
  );
}
