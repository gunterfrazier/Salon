"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import {
  addLocationFromSetup, chooseBusinessType, completeStep, finishSetup, goToStep, inviteFromSetup, launchOnlineBooking,
  markSetupSeen, saveClientChoices, saveOperations, saveTimezone, saveWeeklyHours, setTakesAppointments,
} from "./actions";

type Msg = { ok: boolean; text: string } | null;
const field = "w-full rounded-xl border border-line bg-background px-3 py-2.5";

function Note({ msg }: { msg: Msg }) {
  if (!msg) return null;
  return <p role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-muted" : "font-semibold text-red-700 dark:text-red-300"}`}>{msg.text}</p>;
}

/** The first visit: setup won't open by itself again. */
export function SeenMarker() {
  useEffect(() => {
    void markSetupSeen();
  }, []);
  return null;
}

/** Steps along the top: done, skipped, current; each opens that step. */
export function StepList({ steps, current }: { steps: { key: string; label: string; state: "done" | "skipped" | "todo" }[]; current: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <nav aria-label="Setup steps" className="overflow-x-auto">
      <ol className="flex min-w-max gap-2">
        {steps.map((s, i) => (
          <li key={s.key}>
            <button
              type="button"
              disabled={pending}
              aria-current={s.key === current ? "step" : undefined}
              onClick={() => start(async () => {
                const r = await goToStep(s.key);
                if (r.ok) router.push(`/app/setup?step=${s.key}`);
              })}
              className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm ${s.key === current ? "border-foreground bg-surface font-semibold" : "border-line text-muted"}`}
            >
              <span aria-hidden className={`flex size-5 items-center justify-center rounded-full text-[11px] ${s.state === "done" ? "bg-accent text-on-accent" : "border border-line"}`}>{s.state === "done" ? "✓" : i + 1}</span>
              {s.label}
              {s.state === "skipped" && <span className="text-xs">(skipped)</span>}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** Back, Skip for now, and Save and continue, pinned above the tab bar. */
export function StepFooter({ step, back, canSkip = false, nextLabel = "Continue", beforeNext }: {
  step: string;
  back: string | null;
  canSkip?: boolean;
  nextLabel?: string;
  /** Saves this step's own choices first; returns an error to stay. */
  beforeNext?: () => Promise<string | null>;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<Msg>(null);
  const go = (skipped: boolean) => start(async () => {
    setMsg(null);
    if (!skipped && beforeNext) {
      const problem = await beforeNext();
      if (problem) return setMsg({ ok: false, text: problem });
    }
    const r = await completeStep(step, skipped);
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    router.push(`/app/setup?step=${r.next}`);
  });
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface p-3 [body:has(.tabbar)_&]:bottom-[5.25rem] md:left-40 lg:left-48">
      <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-2">
        {back && <Link href={`/app/setup?step=${back}`} className="staff-control">Back</Link>}
        <span className="flex-1"><Note msg={msg} /></span>
        {canSkip && <button type="button" disabled={pending} onClick={() => go(true)} className="staff-control">Skip for now</button>}
        <button type="button" disabled={pending} onClick={() => go(false)} className="staff-primary">{pending ? "Saving…" : nextLabel}</button>
      </div>
    </div>
  );
}

type FeatureOption = { key: string; label: string; hint: string };
type Profile = { key: "solo" | "team" | "multi"; label: string; description: string; on: string[]; suggested: string[] };

/** Step 1: the kind of business, and a recommended starting set the owner can change. */
export function TypeStep({ profiles, features, initial, initialOn, teamOptIn: optIn }: { profiles: Profile[]; features: FeatureOption[]; initial: Profile["key"] | null; initialOn: string[] | null; teamOptIn: boolean }) {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile["key"] | null>(initial);
  const [on, setOn] = useState<Set<string>>(() => new Set(initialOn ?? (initial ? profiles.find((p) => p.key === initial)!.on : [])));
  const [teamOptIn, setTeamOptIn] = useState(optIn);
  const [showAll, setShowAll] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const [pending, start] = useTransition();
  const p = profiles.find((x) => x.key === profile) ?? null;
  const pick = (k: Profile["key"]) => {
    setProfile(k);
    setOn(new Set(profiles.find((x) => x.key === k)!.on));
  };
  const toggle = (k: string, v: boolean) => setOn((cur) => {
    const next = new Set(cur);
    if (v) next.add(k);
    else next.delete(k);
    return next;
  });
  const listed = p ? [...new Set([...p.on, ...p.suggested])] : [];
  const rest = features.filter((f) => !listed.includes(f.key) && f.key !== "team" && f.key !== "locations");
  const row = (f: FeatureOption) => (
    <li key={f.key}>
      <label className="flex items-start gap-3 py-2">
        <input type="checkbox" className="mt-1 size-5 shrink-0" checked={on.has(f.key)} onChange={(e) => toggle(f.key, e.target.checked)} />
        <span><span className="block font-semibold">{f.label}</span><span className="block text-sm text-muted">{f.hint}</span></span>
      </label>
    </li>
  );
  const byKey = (k: string) => features.find((f) => f.key === k)!;
  return (
    <div className="space-y-5 pb-28">
      <fieldset className="grid gap-3 sm:grid-cols-3">
        <legend className="mb-2 text-lg font-semibold">What kind of business is this?</legend>
        {profiles.map((x) => (
          <label key={x.key} className={`cursor-pointer rounded-2xl border p-4 ${profile === x.key ? "border-foreground bg-surface" : "border-line"}`}>
            <input type="radio" name="profile" className="sr-only" checked={profile === x.key} onChange={() => pick(x.key)} />
            <span className="block font-semibold">{x.label}</span>
            <span className="block text-sm text-muted">{x.description}</span>
          </label>
        ))}
      </fieldset>

      {p && (
        <section className="space-y-3 rounded-2xl border border-line bg-surface p-4">
          <h2 className="text-lg font-semibold">Your starting workspace</h2>
          <p className="text-sm text-muted">Today, Calendar, Clients, Services and Settings are always there. We picked a few to start; change anything. You can turn features on or off later in Settings → Features.</p>
          <ul className="divide-y divide-line">{p.on.filter((k) => k !== "team" && k !== "locations").map((k) => row(byKey(k)))}</ul>
          <h3 className="pt-2 text-sm font-semibold text-muted">Turn on when you need them</h3>
          <ul className="divide-y divide-line">{p.suggested.map((k) => row(byKey(k)))}</ul>
          <button type="button" className="text-sm underline" onClick={() => setShowAll(!showAll)} aria-expanded={showAll}>{showAll ? "Hide other features" : "Show every feature"}</button>
          {showAll && <ul className="divide-y divide-line">{rest.map(row)}</ul>}
          {p.key === "solo" && (
            <label className="flex items-start gap-3 border-t border-line pt-3">
              <input type="checkbox" className="mt-1 size-5" checked={teamOptIn} onChange={(e) => setTeamOptIn(e.target.checked)} />
              <span><span className="block font-semibold">Someone else works with me</span><span className="block text-sm text-muted">An assistant or another stylist. Adds the team step.</span></span>
            </label>
          )}
        </section>
      )}

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface p-3 [body:has(.tabbar)_&]:bottom-[5.25rem] md:left-40 lg:left-48">
        <div className="mx-auto flex max-w-3xl items-center gap-2">
          <span className="flex-1"><Note msg={msg} /></span>
          <button type="button" disabled={pending || !profile} className="staff-primary" onClick={() => start(async () => {
            const r = await chooseBusinessType({ profile: profile!, features: [...on], teamOptIn });
            if (!r.ok) return setMsg({ ok: false, text: r.error });
            router.push(`/app/setup?step=${r.next}`);
          })}>{pending ? "Saving…" : "Continue"}</button>
        </div>
      </div>
    </div>
  );
}

export function TimezoneForm({ value, zones }: { value: string; zones: [string, string][] }) {
  const [tz, setTz] = useState(value);
  const [msg, setMsg] = useState<Msg>(null);
  const [pending, start] = useTransition();
  return (
    <section className="mx-auto max-w-2xl space-y-2 rounded-xl border border-line bg-surface p-4">
      <label className="block text-sm font-semibold" htmlFor="tz">Time zone</label>
      <div className="flex gap-2">
        <select id="tz" value={tz} onChange={(e) => setTz(e.target.value)} className={field}>
          {zones.map(([v, l]) => <option key={v} value={v}>{l} ({v})</option>)}
        </select>
        <button type="button" className="staff-control" disabled={pending || tz === value} onClick={() => start(async () => {
          const r = await saveTimezone(tz);
          setMsg(r.ok ? { ok: true, text: "Saved" } : { ok: false, text: r.error });
        })}>Save</button>
      </div>
      <Note msg={msg} />
    </section>
  );
}

const DAYS = [["sun", "Sun"], ["mon", "Mon"], ["tue", "Tue"], ["wed", "Wed"], ["thu", "Thu"], ["fri", "Fri"], ["sat", "Sat"]] as const;
type Hours = Partial<Record<(typeof DAYS)[number][0], [string, string] | null>>;

/** The salon's weekly hours. */
export function WeeklyHoursForm({ initial }: { initial: Hours }) {
  const [hours, setHours] = useState<Hours>(initial);
  const [msg, setMsg] = useState<Msg>(null);
  const [pending, start] = useTransition();
  const set = (d: (typeof DAYS)[number][0], v: [string, string] | null) => {
    setHours({ ...hours, [d]: v });
    setMsg(null);
  };
  return (
    <section className="space-y-3 rounded-2xl border border-line bg-surface p-4" aria-labelledby="hours-title">
      <h2 id="hours-title" className="text-lg font-semibold">Weekly hours</h2>
      <ul className="space-y-2">
        {DAYS.map(([d, label]) => {
          const h = hours[d] ?? null;
          return (
            <li key={d} className="flex flex-wrap items-center gap-2">
              <label className="flex w-24 items-center gap-2 font-semibold">
                <input type="checkbox" className="size-5" checked={!!h} onChange={(e) => set(d, e.target.checked ? ["09:00", "17:00"] : null)} />
                {label}
              </label>
              {h ? (
                <>
                  <input type="time" aria-label={`${label} opens`} value={h[0]} onChange={(e) => set(d, [e.target.value, h[1]])} className="rounded-lg border border-line bg-background px-2 py-1.5" />
                  <span className="text-muted">to</span>
                  <input type="time" aria-label={`${label} closes`} value={h[1]} onChange={(e) => set(d, [h[0], e.target.value])} className="rounded-lg border border-line bg-background px-2 py-1.5" />
                </>
              ) : <span className="text-sm text-muted">Closed</span>}
            </li>
          );
        })}
      </ul>
      <div className="flex items-center gap-3">
        <button type="button" className="staff-control" disabled={pending} onClick={() => start(async () => {
          const r = await saveWeeklyHours(hours);
          setMsg(r.ok ? { ok: true, text: r.message ?? "Saved" } : { ok: false, text: r.error });
        })}>{pending ? "Saving…" : "Save hours"}</button>
        <Note msg={msg} />
      </div>
      <p className="text-sm text-muted">Holidays and closures are under <Link href="/app/settings/schedule" className="underline">Settings → Schedule</Link>.</p>
    </section>
  );
}

/** Appointments, walk-ins, or both. */
export function OperationsForm({ initial }: { initial: "appointments" | "walkins" | "mixed" }) {
  const [mode, setMode] = useState(initial);
  const [msg, setMsg] = useState<Msg>(null);
  const [pending, start] = useTransition();
  const opts = [
    ["appointments", "Appointments", "Clients book a time."],
    ["mixed", "Appointments and walk-ins", "Book ahead or join the line."],
    ["walkins", "Walk-ins only", "No appointments: clients join the line."],
  ] as const;
  return (
    <fieldset className="space-y-2 rounded-2xl border border-line bg-surface p-4">
      <legend className="px-1 text-lg font-semibold">How clients come in</legend>
      {opts.map(([k, label, hint]) => (
        <label key={k} className="flex items-start gap-3">
          <input type="radio" name="ops" className="mt-1 size-5" checked={mode === k} disabled={pending} onChange={() => {
            setMode(k);
            start(async () => {
              const r = await saveOperations(k);
              setMsg(r.ok ? { ok: true, text: "Saved" } : { ok: false, text: r.error });
            });
          }} />
          <span><span className="block font-semibold">{label}</span><span className="block text-sm text-muted">{hint}</span></span>
        </label>
      ))}
      <Note msg={msg} />
    </fieldset>
  );
}

/** Who takes appointments. */
export function ProvidersForm({ people, me }: { people: { id: string; name: string; role: string; bookable: boolean }[]; me: string }) {
  const [list, setList] = useState(people);
  const [msg, setMsg] = useState<Msg>(null);
  const [pending, start] = useTransition();
  const any = list.some((p) => p.bookable);
  return (
    <section className="space-y-2 rounded-2xl border border-line bg-surface p-4" aria-labelledby="who-title">
      <h2 id="who-title" className="text-lg font-semibold">Who takes appointments</h2>
      <ul className="divide-y divide-line">
        {list.map((p) => (
          <li key={p.id}>
            <label className="flex items-center gap-3 py-2">
              <input type="checkbox" className="size-5" checked={p.bookable} disabled={pending} onChange={(e) => {
                const v = e.target.checked;
                setList(list.map((x) => (x.id === p.id ? { ...x, bookable: v } : x)));
                start(async () => {
                  const r = await setTakesAppointments(p.id, v);
                  setMsg(r.ok ? null : { ok: false, text: r.error });
                });
              }} />
              <span className="font-semibold">{p.name}{p.id === me ? " (you)" : ""}</span>
            </label>
          </li>
        ))}
      </ul>
      {!any && <p className="text-sm">Nobody takes appointments yet. If you don&apos;t, add the person who does in the team step.</p>}
      <p className="text-sm text-muted">Services each person offers and their own hours: <Link href="/app/team" className="underline">Team</Link>.</p>
      <Note msg={msg} />
    </section>
  );
}

/** Invite team members, with a role and the services they offer. */
export function InviteForm({ services }: { services: { id: string; name: string }[] }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("stylist");
  const [all, setAll] = useState(true);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<Msg>(null);
  const [pending, start] = useTransition();
  return (
    <section className="space-y-3 rounded-2xl border border-line bg-surface p-4" aria-labelledby="invite-title">
      <h2 id="invite-title" className="text-lg font-semibold">Invite your team</h2>
      <p className="text-sm text-muted">They sign in with this email. Adding the same email twice doesn&apos;t make a second person.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Jamie Rivera" aria-label="Name" className={field} />
        <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="jamie@example.com" aria-label="Email" type="email" className={field} />
      </div>
      <label className="block text-sm font-semibold">Role
        <select value={role} onChange={(e) => setRole(e.target.value)} className={`${field} mt-1`}>
          <option value="stylist">Stylist</option>
          <option value="manager">Manager</option>
          <option value="front_desk">Front desk</option>
          <option value="renter">Booth renter</option>
        </select>
      </label>
      {role !== "front_desk" && (
        <fieldset className="space-y-1">
          <legend className="text-sm font-semibold">Services they offer</legend>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> All services</label>
          {!all && (
            <div className="grid max-h-48 gap-1 overflow-y-auto sm:grid-cols-2">
              {services.map((s) => (
                <label key={s.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={chosen.has(s.id)} onChange={(e) => {
                    const next = new Set(chosen);
                    if (e.target.checked) next.add(s.id);
                    else next.delete(s.id);
                    setChosen(next);
                  }} />
                  {s.name}
                </label>
              ))}
            </div>
          )}
        </fieldset>
      )}
      <div className="flex items-center gap-3">
        <button type="button" className="staff-control" disabled={pending} onClick={() => start(async () => {
          const r = await inviteFromSetup({ name, email, role, serviceIds: all ? null : [...chosen] });
          setMsg(r.ok ? { ok: true, text: r.message ?? "Added" } : { ok: false, text: r.error });
          if (r.ok) {
            setName("");
            setEmail("");
          }
        })}>{pending ? "Adding…" : "Add to team"}</button>
        <Note msg={msg} />
      </div>
    </section>
  );
}

/** Several locations: add the first other location. */
export function LocationForm({ added }: { added: string[] }) {
  const [f, setF] = useState({ name: "", street: "", city: "", state: "", zip: "", phone: "" });
  const [msg, setMsg] = useState<Msg>(null);
  const [pending, start] = useTransition();
  const input = (k: keyof typeof f, label: string, ph: string) => (
    <input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} placeholder={ph} aria-label={label} className={field} />
  );
  return (
    <section className="space-y-3 rounded-2xl border border-line bg-surface p-4" aria-labelledby="loc-title">
      <h2 id="loc-title" className="text-lg font-semibold">Locations</h2>
      <p className="text-sm text-muted">Each location gets this salon&apos;s services, hours and policies to start, and the features you picked as shared defaults. Its calendar, team and clients start empty.</p>
      {added.length > 0 && <p className="text-sm">Added: {added.join(", ")}. <Link href="/app/switch" className="underline">Switch to a location</Link> to review its hours and staffing.</p>}
      <div className="grid gap-2 sm:grid-cols-2">
        {input("name", "Location name", "Intensity Salon Midtown")}
        {input("phone", "Phone", "(555) 555-0100")}
        {input("street", "Street", "12 Main St")}
        {input("city", "City", "Springfield")}
        {input("state", "State", "AL")}
        {input("zip", "ZIP", "35801")}
      </div>
      <div className="flex items-center gap-3">
        <button type="button" className="staff-control" disabled={pending} onClick={() => start(async () => {
          const r = await addLocationFromSetup(f);
          setMsg(r.ok ? { ok: true, text: r.message ?? "Added" } : { ok: false, text: r.error });
        })}>{pending ? "Adding…" : "Add location"}</button>
        <Note msg={msg} />
      </div>
    </section>
  );
}

/** Step 5: deposits, reminders and waitlist. */
export function ClientChoicesForm({ initial }: { initial: { deposits: boolean; reminders: boolean; waitlist: boolean } }) {
  const [v, setV] = useState(initial);
  const [msg, setMsg] = useState<Msg>(null);
  const [pending, start] = useTransition();
  const opts = [
    ["deposits", "Take deposits", "Ask new or flagged clients for a deposit, by your booking policy."],
    ["reminders", "Send reminders", "Automatic reminders before each visit."],
    ["waitlist", "Keep a waitlist", "Clients wait for an opening and get a text when one frees up."],
  ] as const;
  return (
    <section className="space-y-2 rounded-2xl border border-line bg-surface p-4" aria-labelledby="client-title">
      <h2 id="client-title" className="text-lg font-semibold">Booking choices</h2>
      {opts.map(([k, label, hint]) => (
        <label key={k} className="flex items-start gap-3 py-1">
          <input type="checkbox" className="mt-1 size-5" checked={v[k]} disabled={pending} onChange={(e) => {
            const next = { ...v, [k]: e.target.checked };
            setV(next);
            start(async () => {
              const r = await saveClientChoices(next);
              setMsg(r.ok ? { ok: true, text: "Saved" } : { ok: false, text: r.error });
            });
          }} />
          <span><span className="block font-semibold">{label}</span><span className="block text-sm text-muted">{hint}</span></span>
        </label>
      ))}
      <Note msg={msg} />
    </section>
  );
}

/** Step 6: finish setup and publish booking. */
export function LaunchPanel({ ready, launched, finished, wantsBooking }: { ready: boolean; launched: boolean; finished: boolean; wantsBooking: boolean }) {
  const router = useRouter();
  const [msg, setMsg] = useState<Msg>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: true; message?: string } | { ok: false; error: string }>) => start(async () => {
    const r = await fn();
    setMsg(r.ok ? { ok: true, text: r.message ?? "Done" } : { ok: false, text: r.error });
    if (r.ok) router.refresh();
  });
  return (
    <section className="space-y-3 rounded-2xl border border-line bg-surface p-4" aria-labelledby="launch-title">
      <h2 id="launch-title" className="text-lg font-semibold">Launch</h2>
      {wantsBooking && (
        launched
          ? <p className="text-sm">Online booking is open.</p>
          : <div className="space-y-1">
              <button type="button" className="staff-primary" disabled={pending} onClick={() => run(launchOnlineBooking)}>Publish online booking</button>
              {!ready && <p className="text-sm text-muted">Finish the items above first. You can publish any time later from here.</p>}
            </div>
      )}
      {finished
        ? <p className="text-sm">Setup is finished. Come back any time from Settings → Features.</p>
        : <button type="button" className="staff-control" disabled={pending} onClick={() => run(finishSetup)}>Finish setup</button>}
      <Note msg={msg} />
    </section>
  );
}
