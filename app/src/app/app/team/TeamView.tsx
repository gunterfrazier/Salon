"use client";

import { StaffPageHeader } from "@/components/StaffPageHeader";
import { useState, useTransition } from "react";
import { PERMISSIONS, permissionsFor, ROLES, roleLabel, type Overrides, type Permission, type Role, type RoleOverrides } from "@/lib/auth/permissions";
import { acceptJoinRequest, addTeamMember, copyClientsToMember, createJoinCode, declineJoinRequest, reinstateMember, revokeJoinCode, saveMemberPermissions, saveRolePermissions, saveStylistSettings, saveTeamSettings, suspendMember, updateTeamMember } from "./actions";
import { KEEP_ROLES, keepRuleFor, type KeepRule, type TeamSettings } from "@/lib/team/clients";
import QRCode from "@/components/QRCode";
import { joinLink, JOIN_ROLES } from "@/lib/team/codes";
import type { Hours } from "@/lib/context";
import { STYLIST_COLORS } from "@/lib/staff/stylists";

interface Member {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  role: string;
  active: boolean;
  /** Suspended (e.g. leave): can't sign in to the salon or be booked. */
  suspended?: { at: string; note: string | null } | null;
  /** When their clients were copied to their own business (after leaving). */
  copiedAt?: string | null;
  /** Has signed in at least once. */
  joined: boolean;
  /** Access changes just for this person. */
  permissions?: Overrides;
  stylist: { bookable: boolean; title: string; bio?: string; specialties?: string[]; profilePublic?: boolean; color: string | null; ownColor: string | null; hours: Hours | null; serviceIds: string[] | null };
}

type Svc = { id: string; name: string; category: string };

const input = "rounded-lg border border-line bg-background px-3 py-2 text-base";
const btn = "staff-control";
const EDITABLE: Role[] = ["manager", "stylist", "front_desk", "renter"];

export default function TeamView({ me, isOwner, salon, members, overrides, services = [], salonHours = {}, site = "https://chairvana.app", requests = [], codes = [], teamSettings }: { me: string; isOwner: boolean; salon: string; members: Member[]; overrides: RoleOverrides; services?: Svc[]; salonHours?: Hours; site?: string; requests?: JoinRequest[]; codes?: JoinCode[]; teamSettings: TeamSettings }) {
  const [editing, setEditing] = useState<Member | null>(null);
  const [access, setAccess] = useState<Member | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>, okText?: string) =>
    start(async () => {
      const r = await fn();
      setMsg(r.ok ? (okText ? { ok: true, text: okText } : null) : { ok: false, text: r.error });
    });
  const roleChoices = ROLES.filter((r) => isOwner || r.key !== "owner");
  const active = members.filter((m) => m.active && !m.suspended);
  const suspended = members.filter((m) => m.active && m.suspended);
  const off = members.filter((m) => !m.active);

  return (
    <main className="mx-auto max-w-4xl space-y-4 px-4 py-4">
      <StaffPageHeader title="Team" description={<>Who can sign in to {salon}, and what each role can do.</>} actions={<a href="#add-member" className="staff-primary">Add a team member</a>} />
      {msg && <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "staff-filter text-sm" : "staff-error"}>{msg.text}</p>}

      {requests.length > 0 && <JoinRequests requests={requests} pending={pending} run={run} />}

      <section className="rounded-xl border border-line bg-surface">
        <h2 className="border-b border-line px-4 py-2 font-semibold">People ({active.length})</h2>
        <ul className="divide-y divide-line">
          {active.map((m) => (
            <MemberRow key={m.id} m={m} me={me} roleChoices={roleChoices} isOwner={isOwner} pending={pending} run={run} salon={salon} onSchedule={() => setEditing(m)} onAccess={() => setAccess(m)} copyOnLeave={keepRuleFor(teamSettings, m.role) === "copy"} onCopied={(text) => setMsg({ ok: true, text })} />
          ))}
        </ul>
        {suspended.length > 0 && (
          <div className="border-t border-line px-4 py-2 text-sm">
            <p className="font-semibold">Suspended ({suspended.length})</p>
            <ul className="mt-1 space-y-1">
              {suspended.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {m.name} · {roleLabel(m.role)}
                    <span className="block text-xs text-muted">Since {new Date(m.suspended!.at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}{m.suspended!.note ? ` · ${m.suspended!.note}` : ""}. Not booked, can&rsquo;t open the salon, not billed.</span>
                  </span>
                  <button className={btn} disabled={pending} onClick={() => run(() => reinstateMember(m.id), `${m.name} is back: bookable and can sign in again.`)}>Reinstate</button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {off.length > 0 && (
          <details className="border-t border-line px-4 py-2 text-sm">
            <summary className="cursor-pointer">Removed ({off.length})</summary>
            <ul className="mt-2 space-y-1">
              {off.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>{m.name} · {roleLabel(m.role)}{m.copiedAt && <span className="block text-xs text-muted">Clients copied to their own business {new Date(m.copiedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>}</span>
                  <span className="flex gap-1">
                    {!m.copiedAt && m.joined && (
                      <button className={btn} disabled={pending} onClick={() => confirm(`Copy ${m.name}'s clients (and their color formulas) into ${m.name.split(" ")[0]}'s own Chairvana business? ${salon} keeps its records too.`) && start(async () => { const r = await copyClientsToMember(m.id); setMsg(r.ok ? { ok: true, text: r.text ?? "Copied." } : { ok: false, text: r.error }); })}>
                        Copy their clients
                      </button>
                    )}
                    <button className={btn} disabled={pending} onClick={() => run(() => updateTeamMember(m.id, { active: true }), `${m.name} can sign in again.`)}>Turn back on</button>
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      {access && <AccessSheet m={access} roleOverrides={overrides} onClose={() => setAccess(null)} onSaved={(text) => { setAccess(null); setMsg({ ok: true, text }); }} />}
      {editing && <StylistSheet m={editing} services={services} salonHours={salonHours} onClose={() => setEditing(null)} onSaved={(text) => { setEditing(null); setMsg({ ok: true, text }); }} />}
      <AddMember roleChoices={roleChoices} pending={pending} run={run} salon={salon} />
      <JoinCodes codes={codes} site={site} salon={salon} pending={pending} run={run} />
      <ClientsOnLeave initial={teamSettings} isOwner={isOwner} salon={salon} />
      <RoleMatrix overrides={overrides} isOwner={isOwner} />
    </main>
  );
}

/** Each salon's choice: when someone leaves, who keeps their clients (by role). */
function ClientsOnLeave({ initial, isOwner, salon }: { initial: TeamSettings; isOwner: boolean; salon: string }) {
  const [s, setS] = useState(initial);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const LABEL: Record<string, string> = { renter: "Booth renters", stylist: "Stylists", manager: "Managers" };
  return (
    <section className="space-y-3 rounded-xl border border-line bg-surface p-4">
      <div>
        <h2 className="font-semibold">When someone leaves</h2>
        <p className="text-sm text-muted">Who keeps the clients they served at {salon}. Either way, {salon} keeps its own records; nothing is deleted. A copy goes into their own Chairvana business, with color formulas from their appointments (not text consent).</p>
      </div>
      <ul className="space-y-2">
        {KEEP_ROLES.map((k) => (
          <li key={k} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="font-medium">{LABEL[k]}</span>
            <select className={input} disabled={!isOwner} value={s.clientsOnLeave[k]} onChange={(e) => setS({ clientsOnLeave: { ...s.clientsOnLeave, [k]: e.target.value as KeepRule } })} aria-label={`${LABEL[k]}: who keeps their clients`}>
              <option value="salon">The salon keeps them</option>
              <option value="copy">They get a copy too</option>
            </select>
          </li>
        ))}
      </ul>
      {!isOwner && <p className="text-xs text-muted">Only an owner can change this.</p>}
      {msg && <p role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "" : "font-semibold text-red-700 dark:text-red-300"}`}>{msg.text}</p>}
      {isOwner && (
        <button className="rounded-lg bg-foreground px-4 py-2 font-semibold text-background disabled:opacity-50" disabled={pending} onClick={() => start(async () => { const r = await saveTeamSettings(s); setMsg(r.ok ? { ok: true, text: "Saved." } : { ok: false, text: r.error }); })}>
          Save
        </button>
      )}
    </section>
  );
}

type JoinRequest = { id: string; name: string; email: string; phone: string | null; message: string | null; viaCode: boolean; at: string };
type JoinCode = { id: string; code: string; role: string; autoApprove: boolean; maxUses: number | null; uses: number; expiresAt: string | null; expired: boolean; note: string | null };
type Run = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>, ok?: string) => void;

/** Stylists asking to join: accept with a role, or decline. */
function JoinRequests({ requests, pending, run }: { requests: JoinRequest[]; pending: boolean; run: Run }) {
  const [roles, setRoles] = useState<Record<string, string>>({});
  return (
    <section className="rounded-xl border border-accent bg-accent/10">
      <h2 className="border-b border-line px-4 py-2 font-semibold">Asking to join ({requests.length})</h2>
      <ul className="divide-y divide-line">
        {requests.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
            <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
              <p className="font-medium">{r.name}{r.viaCode && <span className="ml-2 text-xs text-muted">used a join code</span>}</p>
              <p className="text-xs text-muted">{r.email}{r.phone ? ` · ${r.phone}` : ""} · asked {new Date(r.at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</p>
              {r.message && <p className="mt-1 text-sm">&ldquo;{r.message}&rdquo;</p>}
            </div>
            <select className={input} aria-label={`Role for ${r.name}`} value={roles[r.id] ?? "stylist"} onChange={(e) => setRoles({ ...roles, [r.id]: e.target.value })}>
              {JOIN_ROLES.map((k) => <option key={k} value={k}>{roleLabel(k)}</option>)}
            </select>
            <button className="rounded-lg bg-foreground px-3 py-2 text-sm font-semibold text-background disabled:opacity-50" disabled={pending} onClick={() => run(() => acceptJoinRequest(r.id, roles[r.id] ?? "stylist"), `${r.name} joined the team. They keep their own account too.`)}>Accept</button>
            <button className={btn} disabled={pending} onClick={() => confirm(`Decline ${r.name}'s request?`) && run(() => declineJoinRequest(r.id), `Declined ${r.name}.`)}>Decline</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Codes (and QR codes) that sign a stylist up and add them to the team. */
function JoinCodes({ codes, site, salon, pending, run }: { codes: JoinCode[]; site: string; salon: string; pending: boolean; run: Run }) {
  const [f, setF] = useState({ role: "stylist", autoApprove: true, maxUses: "1", days: "14", note: "" });
  const [shown, setShown] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (c: string) => {
    const text = `Join ${salon} on Chairvana: ${joinLink(site, c)} (or enter code ${c} when you sign up).`;
    try {
      if (navigator.share) await navigator.share({ text });
      else await navigator.clipboard.writeText(text);
      setCopied(c);
    } catch {
      /* closed the share sheet */
    }
  };
  return (
    <section className="space-y-3 rounded-xl border border-line bg-surface p-4">
      <div>
        <h2 className="font-semibold">Join codes</h2>
        <p className="text-sm text-muted">Give a new stylist a code or let them scan its QR code. They sign up (or sign in), and join the team with the role you pick. Approved right away, or as a request you accept.</p>
      </div>
      {codes.length > 0 && (
        <ul className="divide-y divide-line rounded-lg border border-line">
          {codes.map((c) => {
            const expired = c.expired;
            const usedUp = c.maxUses !== null && c.uses >= c.maxUses;
            return (
              <li key={c.id} className="space-y-2 px-3 py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-lg tracking-widest">{c.code}</span>
                  <span className="text-xs text-muted">
                    {roleLabel(c.role)} · {c.autoApprove ? "joins right away" : "you approve"} · {c.maxUses === null ? `${c.uses} used` : `${c.uses} of ${c.maxUses} used`}
                    {c.expiresAt ? ` · ${expired ? "expired" : `until ${new Date(c.expiresAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`}` : ""}
                    {c.note ? ` · ${c.note}` : ""}
                  </span>
                  {(expired || usedUp) && <span className="rounded-full bg-background px-2 text-[11px] font-semibold text-muted">not usable</span>}
                  <span className="ml-auto flex gap-1">
                    <button className={btn} onClick={() => setShown(shown === c.id ? null : c.id)}>{shown === c.id ? "Hide QR" : "QR code"}</button>
                    <button className={btn} onClick={() => copy(c.code)}>{copied === c.code ? "Copied" : "Share"}</button>
                    <button className={btn} disabled={pending} onClick={() => confirm(`Turn off code ${c.code}? It stops working right away.`) && run(() => revokeJoinCode(c.id), `Code ${c.code} turned off.`)}>Turn off</button>
                  </span>
                </div>
                {shown === c.id && (
                  <div className="flex flex-wrap items-center gap-4 rounded-lg bg-white p-3 text-black">
                    <QRCode text={joinLink(site, c.code)} label={`Join ${salon}`} />
                    <p className="text-sm">Scan to join <strong>{salon}</strong><br />or enter code <span className="font-mono font-semibold">{c.code}</span><br />at chairvana.app/signup</p>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-sm">
          Role
          <select className={`${input} mt-1 w-full`} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>
            {JOIN_ROLES.map((k) => <option key={k} value={k}>{roleLabel(k)}</option>)}
          </select>
        </label>
        <label className="text-sm">
          Note (only you see it)
          <input className={`${input} mt-1 w-full`} value={f.note} maxLength={80} placeholder="e.g. Jamie, new assistant" onChange={(e) => setF({ ...f, note: e.target.value })} />
        </label>
        <label className="text-sm">
          Can be used
          <select className={`${input} mt-1 w-full`} value={f.maxUses} onChange={(e) => setF({ ...f, maxUses: e.target.value })}>
            <option value="1">Once (one person)</option>
            <option value="5">5 times</option>
            <option value="20">20 times</option>
            <option value="">No limit</option>
          </select>
        </label>
        <label className="text-sm">
          Works for
          <select className={`${input} mt-1 w-full`} value={f.days} onChange={(e) => setF({ ...f, days: e.target.value })}>
            <option value="1">1 day</option>
            <option value="7">1 week</option>
            <option value="14">2 weeks</option>
            <option value="30">30 days</option>
            <option value="">Until I turn it off</option>
          </select>
        </label>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={f.autoApprove} onChange={(e) => setF({ ...f, autoApprove: e.target.checked })} />
        Join right away (untick to approve each person yourself)
      </label>
      <button
        className="rounded-lg bg-foreground px-4 py-2 font-semibold text-background disabled:opacity-50"
        disabled={pending}
        onClick={() =>
          run(async () => {
            const r = await createJoinCode({ role: f.role, autoApprove: f.autoApprove, maxUses: f.maxUses ? Number(f.maxUses) : null, days: f.days ? Number(f.days) : null, note: f.note });
            if (r.ok && r.code) setF({ ...f, note: "" });
            return r;
          }, "New join code ready. Tap QR code to show it, or Share to send it.")
        }
      >
        Make a join code
      </button>
    </section>
  );
}

function inviteText(salon: string, name: string, email: string) {
  return `Hi ${name.split(" ")[0]}, you've been added to ${salon} on Chairvana. Sign in at https://chairvana.app/app/login with ${email}: tap "Email me a sign-in link", then set a password in Account.`;
}

function ShareInvite({ salon, name, email }: { salon: string; name: string; email: string }) {
  const [copied, setCopied] = useState(false);
  const text = inviteText(salon, name, email);
  return (
    <button
      type="button"
      className="text-xs underline"
      onClick={async () => {
        if (navigator.share) {
          try {
            await navigator.share({ text });
            return;
          } catch {
            /* fall back to copy */
          }
        }
        await navigator.clipboard.writeText(text);
        setCopied(true);
      }}
    >
      {copied ? "Invite copied" : "Send invite"}
    </button>
  );
}

function MemberRow({ m, me, roleChoices, isOwner, pending, run, salon, onSchedule, onAccess, copyOnLeave, onCopied }: { m: Member; me: string; roleChoices: typeof ROLES; isOwner: boolean; pending: boolean; run: (fn: () => Promise<{ ok: true } | { ok: false; error: string }>, ok?: string) => void; salon: string; onSchedule: () => void; onAccess: () => void; copyOnLeave: boolean; onCopied: (text: string) => void }) {
  const custom = Object.keys(m.permissions ?? {}).length;
  const lockedOwner = m.role === "owner" && !isOwner;
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
      <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
        <p className="font-medium">
          {m.name}
          {m.id === me && <span className="text-muted"> (you)</span>}
        </p>
        <p className="text-xs text-muted">
          {m.email ?? "No email"}
          {m.phone ? ` · ${m.phone}` : ""}
          {!m.joined && " · hasn't signed in yet"}
        </p>
        <p className="text-xs">
          {m.stylist.bookable ? (
            <>
              {m.stylist.color && <span className="mr-1 inline-block h-2.5 w-2.5 rounded-full align-middle" style={{ background: m.stylist.color }} aria-hidden />}
              Takes appointments{m.stylist.title ? ` · ${m.stylist.title}` : ""}
              {m.stylist.hours ? " · own hours" : ""}
              {m.stylist.serviceIds ? ` · ${m.stylist.serviceIds.length} services` : ""}
            </>
          ) : (
            <span className="text-muted">Doesn&apos;t take appointments</span>
          )}{" "}
          <button type="button" className="underline" onClick={onSchedule}>Schedule &amp; services</button>
          {isOwner && m.role !== "owner" && (
            <>
              {" · "}
              <button type="button" className="underline" onClick={onAccess}>Access</button>
              {custom > 0 && <span className="ml-1 rounded-full bg-accent/15 px-1.5 text-[11px] font-semibold">custom</span>}
            </>
          )}
        </p>
        {!m.joined && m.email && <ShareInvite salon={salon} name={m.name} email={m.email} />}
      </div>
      <select
        className={input}
        value={m.role}
        disabled={pending || lockedOwner}
        aria-label={`${m.name}'s role`}
        onChange={(e) => run(() => updateTeamMember(m.id, { role: e.target.value }), `${m.name} is now ${roleLabel(e.target.value)}.`)}
      >
        {(lockedOwner ? ROLES.filter((r) => r.key === "owner") : roleChoices).map((r) => (
          <option key={r.key} value={r.key}>{r.label}</option>
        ))}
      </select>
      {m.id !== me && !lockedOwner && (
        <>
          <button
            className={btn}
            disabled={pending}
            onClick={() => {
              const note = prompt(`Suspend ${m.name}? For time away they'll come back from (like medical leave). They stay on the team but can't sign in to ${salon} or be booked, and won't be billed. Reason (optional):`, "");
              if (note === null) return;
              run(async () => {
                const r = await suspendMember(m.id, note);
                return r.ok && r.upcoming ? { ok: false as const, error: `${m.name} is suspended. They still have ${r.upcoming} upcoming appointment${r.upcoming === 1 ? "" : "s"}: move or cancel them in Calendar.` } : r;
              }, `${m.name} is suspended.`);
            }}
          >
            Suspend
          </button>
          <button
            className={btn}
            disabled={pending}
            onClick={() =>
              confirm(`Remove ${m.name} from the team? They won't be able to sign in to ${salon}. Their history stays, and you can turn them back on later.${copyOnLeave ? ` Per your setting, they get a copy of their clients in their own Chairvana business.` : ""}`) &&
              run(async () => {
                const r = await updateTeamMember(m.id, { active: false });
                if (!r.ok || !copyOnLeave) return r;
                const c = await copyClientsToMember(m.id);
                onCopied(c.ok ? `${m.name} was removed. ${c.text ?? ""}` : `${m.name} was removed. Their clients weren't copied: ${c.error}`);
                return { ok: true as const };
              }, copyOnLeave ? undefined : `${m.name} was removed from the team.`)
            }
          >
            Remove
          </button>
        </>
      )}
    </li>
  );
}

function AddMember({ roleChoices, pending, run, salon }: { roleChoices: typeof ROLES; pending: boolean; run: (fn: () => Promise<{ ok: true } | { ok: false; error: string }>, ok?: string) => void; salon: string }) {
  const [f, setF] = useState({ name: "", email: "", phone: "", role: "stylist" });
  const [added, setAdded] = useState<{ name: string; email: string } | null>(null);
  return (
    <section id="add-member" aria-labelledby="add-member-heading" className="scroll-mt-20 space-y-3 rounded-xl border border-line bg-surface p-4">
      <h2 id="add-member-heading" className="font-semibold">Add a team member</h2>
      <div className="grid gap-2 sm:grid-cols-2">
        <input className={input} placeholder="Name" aria-label="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <input className={input} placeholder="Email (they sign in with this)" aria-label="Email" inputMode="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        <input className={input} placeholder="Mobile (optional)" aria-label="Mobile" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
        <select className={input} value={f.role} aria-label="Role" onChange={(e) => setF({ ...f, role: e.target.value })}>
          {roleChoices.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
        </select>
      </div>
      <p className="text-xs text-muted">{ROLES.find((r) => r.key === f.role)?.description}</p>
      <button
        className="rounded-lg bg-foreground px-4 py-2 font-semibold text-background disabled:opacity-50"
        disabled={pending || !f.name.trim() || !f.email.trim()}
        onClick={() => {
          const who = { name: f.name.trim(), email: f.email.trim().toLowerCase() };
          run(async () => {
            const r = await addTeamMember(f);
            if (r.ok) {
              setAdded(who);
              setF({ name: "", email: "", phone: "", role: f.role });
            }
            return r;
          }, `${who.name} was added.`);
        }}
      >
        Add
      </button>
      {added && (
        <div className="rounded-lg bg-background p-3 text-sm">
          <p>Let {added.name} know how to sign in:</p>
          <p className="mt-1 text-muted">{inviteText(salon, added.name, added.email)}</p>
          <ShareInvite salon={salon} name={added.name} email={added.email} />
        </div>
      )}
    </section>
  );
}

function RoleMatrix({ overrides, isOwner }: { overrides: RoleOverrides; isOwner: boolean }) {
  const [o, setO] = useState<RoleOverrides>(overrides);
  const [role, setRole] = useState<Role>("manager");
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [saving, start] = useTransition();
  const has = (role: Role, p: Permission) => permissionsFor(role, o).has(p);
  const flip = (role: Role, p: Permission, on: boolean) => {
    const without = { ...o, [role]: { ...(o[role] ?? {}) } } as RoleOverrides;
    delete without[role]![p];
    const base = permissionsFor(role, without).has(p);
    const next = without;
    if (on === base) delete next[role]![p];
    else next[role]![p] = on;
    setO(next);
    setDirty(true);
    setMsg(null);
  };
  const groups = [...new Set(PERMISSIONS.map((p) => p.group))];

  return (
    <section className="rounded-xl border border-line bg-surface p-4">
      <h2 className="font-semibold">What each role can do</h2>
      <p className="text-sm text-muted">{isOwner ? "Switch anything on or off. Owners always have everything." : "Only an owner can change these."}</p>
      <div className="mt-3 flex flex-wrap gap-2" role="tablist" aria-label="Role">
        {EDITABLE.map((r) => (
          <button key={r} type="button" role="tab" aria-selected={role === r} onClick={() => setRole(r)} className={`rounded-lg px-3 py-1.5 text-sm ${role === r ? "bg-foreground font-semibold text-background" : "border border-line"}`}>
            {roleLabel(r)}
          </button>
        ))}
      </div>
      <p className="mt-2 text-sm text-muted">{ROLES.find((x) => x.key === role)?.description}</p>
      {groups.map((g) => (
        <fieldset key={g} className="mt-3">
          <legend className="text-xs font-semibold uppercase tracking-wide text-muted">{g}</legend>
          <ul className="mt-1 divide-y divide-line">
            {PERMISSIONS.filter((p) => p.group === g).map((p) => (
              <li key={p.key}>
                <label className="flex cursor-pointer items-start justify-between gap-3 py-2 text-sm">
                  <span>
                    {p.label}
                    {"hint" in p && <span className="block text-xs text-muted">{p.hint}</span>}
                  </span>
                  <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0" checked={has(role, p.key)} disabled={!isOwner} onChange={(e) => flip(role, p.key, e.target.checked)} aria-label={`${roleLabel(role)}: ${p.label}`} />
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      ))}
      {isOwner && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            className="rounded-lg bg-foreground px-4 py-2 font-semibold text-background disabled:opacity-50"
            disabled={!dirty || saving}
            onClick={() => start(async () => {
              const r = await saveRolePermissions(o);
              setMsg(r.ok ? "Saved. Changes apply the next time each person opens a page." : r.error);
              if (r.ok) setDirty(false);
            })}
          >
            {saving ? "Saving…" : "Save"}
          </button>
          <button className={btn} disabled={saving} onClick={() => { setO({}); setDirty(true); }}>Back to defaults</button>
          {msg && <p role="status" className="text-sm">{msg}</p>}
        </div>
      )}
    </section>
  );
}

const DAYS = [["sun", "Sun"], ["mon", "Mon"], ["tue", "Tue"], ["wed", "Wed"], ["thu", "Thu"], ["fri", "Fri"], ["sat", "Sat"]] as const;

/** Takes appointments, title, color, own hours and services for one team member. */
function StylistSheet({ m, services, salonHours, onClose, onSaved }: { m: Member; services: Svc[]; salonHours: Hours; onClose: () => void; onSaved: (text: string) => void }) {
  const [bookable, setBookable] = useState(m.stylist.bookable);
  const [title, setTitle] = useState(m.stylist.title);
  const [bio, setBio] = useState(m.stylist.bio ?? "");
  const [specialties, setSpecialties] = useState((m.stylist.specialties ?? []).join(", "));
  const [profilePublic, setProfilePublic] = useState(m.stylist.profilePublic !== false);
  const [color, setColor] = useState<string | null>(m.stylist.ownColor);
  const [ownHours, setOwnHours] = useState(!!m.stylist.hours);
  const [hours, setHours] = useState<Hours>(m.stylist.hours ?? salonHours);
  const [allServices, setAllServices] = useState(!m.stylist.serviceIds);
  const [picked, setPicked] = useState<Set<string>>(new Set(m.stylist.serviceIds ?? services.map((x) => x.id)));
  const [error, setError] = useState<string | null>(null);
  const [saving, start] = useTransition();
  const cats = [...new Set(services.map((x) => x.category))];

  const save = () =>
    start(async () => {
      const r = await saveStylistSettings(m.id, { bookable, title, bio, specialties: specialties.split(",").map((x) => x.trim()).filter(Boolean), profilePublic, color, hours: ownHours ? hours : null, serviceIds: allServices ? null : [...picked] });
      if (r.ok) onSaved(`Saved ${m.name}'s schedule and services.`);
      else setError(r.error);
    });

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={`${m.name}: schedule and services`} className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-surface p-5 sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold">{m.name}</h2>
          <button onClick={onClose} className="rounded-lg px-2 py-1 text-xl" aria-label="Close">×</button>
        </div>
        <label className="flex items-center justify-between gap-3 py-2">
          <span className="font-medium">Takes appointments</span>
          <input type="checkbox" className="h-5 w-5" checked={bookable} onChange={(e) => setBookable(e.target.checked)} />
        </label>
        {bookable && (
          <div className="space-y-4">
            <label className="block text-sm">
              Title (shown to clients)
              <input className={`${input} mt-1 w-full`} placeholder="e.g. Color specialist" value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label className="block text-sm">
              Short bio (shown on the salon page)
              <textarea className={`${input} mt-1 w-full`} rows={3} maxLength={500} value={bio} onChange={(e) => setBio(e.target.value)} />
            </label>
            <label className="block text-sm">
              Specialties (comma-separated, up to 8)
              <input className={`${input} mt-1 w-full`} placeholder="e.g. Blonding, Curly cuts, Extensions" value={specialties} onChange={(e) => setSpecialties(e.target.value)} />
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="h-5 w-5" checked={profilePublic} onChange={(e) => setProfilePublic(e.target.checked)} />
              Feature on the salon&apos;s website (team list and profile page)
            </label>
            <div>
              <p className="text-sm">Calendar color</p>
              <div className="mt-1 flex flex-wrap gap-2">
                <button type="button" onClick={() => setColor(null)} aria-pressed={color === null} className={`rounded-lg border px-2 py-1 text-xs ${color === null ? "border-foreground font-semibold" : "border-line"}`}>Auto</button>
                {STYLIST_COLORS.map((c) => (
                  <button key={c} type="button" onClick={() => setColor(c)} aria-label={`Color ${c}`} aria-pressed={color === c} className={`h-7 w-7 rounded-full border-2 ${color === c ? "border-foreground" : "border-transparent"}`} style={{ background: c }} />
                ))}
              </div>
            </div>
            <fieldset>
              <legend className="text-sm font-semibold">Hours</legend>
              <label className="mt-1 flex items-center gap-2 text-sm">
                <input type="radio" checked={!ownHours} onChange={() => setOwnHours(false)} /> Same as the salon
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="radio" checked={ownHours} onChange={() => setOwnHours(true)} /> Their own hours
              </label>
              {ownHours && (
                <ul className="mt-2 space-y-1">
                  {DAYS.map(([k, label]) => {
                    const h = hours[k] ?? null;
                    return (
                      <li key={k} className="flex flex-wrap items-center gap-2 text-sm">
                        <label className="flex w-16 items-center gap-1">
                          <input type="checkbox" checked={!!h} onChange={(e) => setHours({ ...hours, [k]: e.target.checked ? (salonHours[k] ?? ["09:00", "17:00"]) : null })} />
                          {label}
                        </label>
                        {h ? (
                          <>
                            <input type="time" className={input} value={h[0]} onChange={(e) => setHours({ ...hours, [k]: [e.target.value, h[1]] })} aria-label={`${label} start`} />
                            <span>to</span>
                            <input type="time" className={input} value={h[1]} onChange={(e) => setHours({ ...hours, [k]: [h[0], e.target.value] })} aria-label={`${label} end`} />
                          </>
                        ) : (
                          <span className="text-muted">Off</span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </fieldset>
            <fieldset>
              <legend className="text-sm font-semibold">Services</legend>
              <label className="mt-1 flex items-center gap-2 text-sm">
                <input type="radio" checked={allServices} onChange={() => setAllServices(true)} /> All services
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="radio" checked={!allServices} onChange={() => setAllServices(false)} /> Only these
              </label>
              {!allServices && (
                <div className="mt-2 space-y-2">
                  {cats.map((c) => (
                    <div key={c}>
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{c}</p>
                      {services.filter((x) => x.category === c).map((x) => (
                        <label key={x.id} className="flex items-center gap-2 py-0.5 text-sm">
                          <input
                            type="checkbox"
                            checked={picked.has(x.id)}
                            onChange={(e) => setPicked((prev) => {
                              const next = new Set(prev);
                              if (e.target.checked) next.add(x.id);
                              else next.delete(x.id);
                              return next;
                            })}
                          />
                          {x.name}
                        </label>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </fieldset>
          </div>
        )}
        {error && <p role="alert" className="mt-3 text-sm font-semibold text-red-700 dark:text-red-300">{error}</p>}
        <button className="mt-4 w-full rounded-lg bg-foreground px-4 py-2.5 font-semibold text-background disabled:opacity-50" disabled={saving} onClick={save}>
          {saving ? "Saving…" : "Save"}
        </button>
      </div>
    </div>
  );
}

/** One person's access: starts from their role; anything changed here applies only to them. */
function AccessSheet({ m, roleOverrides, onClose, onSaved }: { m: Member; roleOverrides: RoleOverrides; onClose: () => void; onSaved: (text: string) => void }) {
  const [mine, setMine] = useState<Overrides>(m.permissions ?? {});
  const [error, setError] = useState<string | null>(null);
  const [saving, start] = useTransition();
  const has = (p: Permission) => permissionsFor(m.role, roleOverrides, mine).has(p);
  const fromRole = (p: Permission) => {
    const rest = { ...mine };
    delete rest[p];
    return permissionsFor(m.role, roleOverrides, rest).has(p);
  };
  const flip = (p: Permission, on: boolean) => {
    const next = { ...mine };
    if (on === fromRole(p)) delete next[p];
    else next[p] = on;
    setMine(next);
  };
  const groups = [...new Set(PERMISSIONS.map((p) => p.group))];
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="access-title" className="flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-2xl bg-surface sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <h2 id="access-title" className="text-lg font-bold">{m.name}&rsquo;s access</h2>
          <button onClick={onClose} className="rounded-lg px-2 py-1 text-xl" aria-label="Close">×</button>
        </div>
        <div className="overflow-y-auto px-5 py-3">
          <p className="text-sm text-muted">Starts from what a {roleLabel(m.role)} can do. Anything you change here applies only to {m.name.split(" ")[0]}.</p>
          {groups.map((g) => (
            <fieldset key={g} className="mt-3">
              <legend className="text-xs font-semibold uppercase tracking-wide text-muted">{g}</legend>
              <ul className="mt-1 divide-y divide-line">
                {PERMISSIONS.filter((p) => p.group === g).map((p) => (
                  <li key={p.key}>
                    <label className="flex cursor-pointer items-start justify-between gap-3 py-2 text-sm">
                      <span>
                        {p.label}
                        {p.key in mine && <span className="ml-1 rounded-full bg-accent/15 px-1.5 text-[11px] font-semibold">{mine[p.key] ? "added" : "removed"}</span>}
                        {"hint" in p && <span className="block text-xs text-muted">{p.hint}</span>}
                      </span>
                      <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0" checked={has(p.key)} onChange={(e) => flip(p.key, e.target.checked)} aria-label={`${m.name}: ${p.label}`} />
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-5 py-3">
          <button className={btn} disabled={saving || !Object.keys(mine).length} onClick={() => setMine({})}>Same as role</button>
          {error && <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-300">{error}</p>}
          <button
            className="rounded-lg bg-foreground px-4 py-2 font-semibold text-background disabled:opacity-50"
            disabled={saving}
            onClick={() => start(async () => {
              const r = await saveMemberPermissions(m.id, mine);
              if (r.ok) onSaved(`Saved ${m.name}'s access. It applies the next time they open a page.`);
              else setError(r.error);
            })}
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}
