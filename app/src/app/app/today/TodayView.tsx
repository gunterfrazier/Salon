import Link from "next/link";
import { StatusChip } from "@/components/StatusChip";
import { duration, money } from "@/lib/format";
import { nextActionable, type Agenda } from "@/lib/today/agenda";
import { addDays, formatDay, formatTime, formatTimeRange, zoneLabel } from "@/lib/time/zone";

const STATUS_LABEL: Record<string, string> = {
  pending: "Pending deposit",
  completed: "Checked out",
  no_show: "No-show",
  checked_in: "Checked in",
  in_service: "In service",
  booked: "Booked",
  confirmed: "Confirmed",
};

/** The day at a glance: who's coming, what they're having, what's owed, and open time. */
export default function TodayView({
  agenda, today, timezone, closureLabel, basePath = "/app/today", preparation, supply = {}, sample = false, stylists = [], viewStaff = null, staffNames = null,
}: {
  agenda: Agenda; today: string; timezone: string; closureLabel: string | null; basePath?: string;
  sample?: boolean;
  supply?: Record<string, readonly string[]>;
  preparation?: {
    formula?: { formula_text: string; developer: string | null } | null;
    stock: { known: boolean; warnings: string[] } | null;
    hasFormulaAccess: boolean;
    hasStockAccess: boolean;
  };
  /** Whose day to show (owners/managers with several stylists). */
  stylists?: { id: string; name: string }[];
  viewStaff?: string | null;
  /** Show the stylist on each row (everyone's day). */
  staffNames?: Record<string, string> | null;
}) {
  const who = viewStaff ?? "all";
  const q = (d: string) => `${basePath}?date=${d}${stylists.length > 1 ? `&staff=${who}` : ""}`;
  const tz = timezone;
  const { date, items, gaps, summary } = agenda;
  const next = nextActionable(agenda);
  const calendar = (id: string) => sample ? "#sample-appointment" : `/app/calendar?date=${date}&appointment=${id}`;
  const label = date === today ? "Today" : date === addDays(today, 1) ? "Tomorrow" : date === addDays(today, -1) ? "Yesterday" : formatDay(date, { weekday: "long" });
  const nav = (d: string, text: string) => (
    <Link href={q(d)} className="rounded-lg border border-line px-3 py-2 text-sm hover:bg-background">
      {text}
    </Link>
  );

  // Interleave open gaps with appointments, in time order.
  const rows: ({ kind: "appt"; i: (typeof items)[number] } | { kind: "gap"; g: (typeof gaps)[number] })[] = [
    ...items.map((i) => ({ kind: "appt" as const, i, t: i.appt.start })),
    ...gaps.map((g) => ({ kind: "gap" as const, g, t: g.start.toISOString() })),
  ].sort((a, b) => a.t.localeCompare(b.t));

  return (
    <main className="mx-auto max-w-6xl px-4 py-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold">{label}</h1>
          <p className="text-sm text-muted">
            {formatDay(date, { weekday: "long", month: "long", day: "numeric", year: "numeric" })} · {zoneLabel(tz, new Date(`${date}T18:00:00Z`))}
          </p>
        </div>
        {stylists.length > 1 && (
          <nav aria-label="Whose day" className="flex w-full flex-wrap gap-2 text-sm">
            {[{ id: "all", name: "Everyone" }, ...stylists].map((s) => (
              <Link key={s.id} href={`${basePath}?date=${date}&staff=${s.id}`} aria-current={who === s.id ? "page" : undefined} className={`rounded-lg px-3 py-1.5 ${who === s.id ? "bg-foreground font-semibold text-background" : "border border-line"}`}>
                {s.name.split(" ")[0]}
              </Link>
            ))}
          </nav>
        )}
        {!sample && <nav aria-label="Day" className="flex flex-wrap gap-2">
          {nav(addDays(date, -1), "‹ Previous")}
          {date !== today && nav(today, "Today")}
          {nav(addDays(date, 1), "Next ›")}
          <Link href={`/app/calendar?date=${date}`} className="rounded-lg border border-line px-3 py-2 text-sm hover:bg-background">
            Open in calendar
          </Link>
        </nav>}
      </div>

      <section aria-label="Summary" className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Appointments" value={String(summary.count)} />
        <Stat label="Expected" value={money(summary.expected)} />
        <Stat label="Deposits due" value={summary.depositsDue ? money(summary.depositsDue) : "None"} warn={summary.depositsDue > 0} />
        <Stat label="Booked time" value={summary.bookedMinutes ? duration(summary.bookedMinutes) : "—"} />
      </section>
      {(summary.newClients > 0 || summary.flagged > 0) && (
        <p className="mt-2 text-sm">
          {summary.newClients > 0 && <span>{summary.newClients} new client{summary.newClients === 1 ? "" : "s"}. </span>}
          {summary.flagged > 0 && <span className="font-semibold">{summary.flagged} flagged client{summary.flagged === 1 ? "" : "s"} — check before they arrive.</span>}
        </p>
      )}

      <div className="mt-5 grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        <section aria-label="Appointment preparation" className="space-y-3">
          {next ? (
            <>
              <Link href={calendar(next.appt.id)} className="block rounded-2xl bg-[#2c182d] p-5 text-[#f5f0e7] focus-visible:outline-2 focus-visible:outline-offset-2">
                <h2 className="text-sm font-semibold text-water">{next.when === "now" || ["checked_in", "in_service"].includes(next.appt.status) ? "Current appointment" : "Next appointment"}</h2>
                <p className="mt-2 text-xl font-bold">{next.appt.clientName}</p>
                <p>{formatTimeRange(new Date(next.appt.start), new Date(next.appt.end), tz)}</p>
                <p className="mt-1">{next.appt.services.map((service) => service.name).join(" + ")}</p>
                <p className="mt-3 text-sm font-semibold underline">{STATUS_LABEL[next.appt.status] ?? "Open appointment"} · Details</p>
              </Link>
              {preparation?.hasFormulaAccess && (
                <section className="rounded-xl border border-line bg-surface p-4">
                  <h2 className="font-semibold"><Link href={sample ? "#sample-appointment" : `/app/clients/${next.appt.clientId}#color-formulas`} className="underline">Last color formula</Link></h2>
                  <p className="mt-1 text-sm break-words text-muted">
                    {preparation.formula
                      ? [preparation.formula.formula_text, preparation.formula.developer].filter(Boolean).join(" · ")
                      : preparation.formula === null ? "No prior formula recorded." : "Formula unavailable."}
                  </p>
                </section>
              )}
              {preparation?.hasStockAccess && (
                <section className="rounded-xl border border-line bg-surface p-4">
                  <h2 className="font-semibold"><Link href={sample ? "#sample-appointment" : "/app/inventory"} className="underline">Stock check</Link></h2>
                  {preparation.stock?.warnings.map((warning) => <p key={warning} className="mt-1 text-sm">{warning}</p>)}
                  {!preparation.stock?.known && <p className="mt-1 text-sm text-muted">Stock not fully verified.</p>}
                  {preparation.stock?.known && !preparation.stock.warnings.length && <p className="mt-1 text-sm text-muted">In stock for the last recorded usage.</p>}
                </section>
              )}
            </>
          ) : <p className="rounded-xl border border-line bg-surface p-4">No upcoming appointments for this day.</p>}
        </section>
        <section aria-labelledby="agenda-heading">
          <h2 id="agenda-heading" className="text-xl font-bold">{date === today ? "Today’s agenda" : "Agenda"}</h2>
      {agenda.closed && (
        <p className="mt-4 rounded-xl border border-line bg-surface p-3 text-sm">
          <strong>Closed{closureLabel ? `: ${closureLabel}` : ""}.</strong> {items.length ? "These appointments were booked anyway." : "Nothing booked."}
        </p>
      )}
      {!agenda.closed && agenda.open && agenda.close && <p className="mt-4 text-sm text-muted">Open {formatTimeRange(agenda.open, agenda.close, tz)}</p>}

      <ol className="mt-2 space-y-2">
        {rows.map((r) =>
          r.kind === "gap" ? (
            <li key={`g-${r.g.start.toISOString()}`} className="rounded-xl border border-dashed border-line px-3 py-2 text-sm text-muted">
              Open {formatTimeRange(r.g.start, r.g.end, tz)} · {duration(r.g.minutes)}
              {!sample && <Link href={`/app/calendar?date=${date}`} className="ml-2 underline">Book</Link>}
            </li>
          ) : (
            <AgendaRow key={r.i.appt.id} item={r.i} tz={tz} date={date} sample={sample} supply={supply[r.i.appt.clientId] ?? []} stylist={staffNames?.[r.i.appt.staffId] ?? null} />
          ),
        )}
        {rows.length === 0 && !agenda.closed && <li className="rounded-xl border border-line bg-surface p-4 text-sm">Nothing booked yet.</li>}
      </ol>
        </section>
      </div>
    </main>
  );
}

function Stat({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className={`rounded-xl border bg-surface p-3 ${warn ? "border-foreground" : "border-line"}`}>
      <p className="text-xs text-muted">{label}</p>
      <p className="text-lg font-semibold">{value}</p>
    </div>
  );
}

function AgendaRow({ item, tz, date, sample, supply, stylist }: { item: Agenda["items"][number]; tz: string; date: string; sample: boolean; supply: readonly string[]; stylist: string | null }) {
  const a = item.appt;
  const start = new Date(a.start);
  const phone = a.clientPhone?.replace(/[^\d+]/g, "");
  return (
    <li className={`rounded-xl border bg-surface p-3 ${item.when === "now" ? "border-foreground border-2" : "border-line"} ${item.when === "done" ? "opacity-70" : ""}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <p className="font-semibold">
          {formatTime(start, tz)}
          {item.when === "now" && <span className="ml-2 text-xs font-semibold uppercase">· Now</span>}
          {STATUS_LABEL[a.status] && <span className="ml-2 text-xs font-semibold uppercase text-muted">· {STATUS_LABEL[a.status]}</span>}
        </p>
        <p className="text-sm text-muted">
          until {formatTime(new Date(a.end), tz)} · {money(item.total)}
        </p>
      </div>
      <p className="mt-1">
        {sample ? <strong>{a.clientName}</strong> : <Link href={`/app/clients/${a.clientId}`} className="font-semibold underline">{a.clientName}</Link>}
        {stylist && <span className="text-sm text-muted"> with {stylist.split(" ")[0]}</span>}
        <span className="text-muted"> — {a.services.map((s) => s.name).join(", ")}</span>
      </p>
      {item.chips.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-1">
          {item.chips.map((c, i) => (
            <StatusChip key={i} status={c.status} text={c.text} size="sm" />
          ))}
        </div>
      )}
      {a.notes && <p className="mt-1 text-sm">Note: {a.notes}</p>}
      {supply.map((warning) => (
        <p key={warning} className="mt-1 rounded-lg bg-amber-50 px-2 py-1 text-sm text-amber-950 dark:bg-amber-950 dark:text-amber-100">Stock: {warning}</p>
      ))}
      <div className="mt-2 flex flex-wrap gap-2 text-sm">
        {!sample && <Link href={`/app/calendar?date=${date}&appointment=${a.id}`} className="rounded-lg border border-line px-3 py-1.5 hover:bg-background">Details</Link>}
        {!sample && phone && (
          <>
            <a href={`tel:${phone}`} className="rounded-lg border border-line px-3 py-1.5 hover:bg-background">
              Call
            </a>
            <a href={`sms:${phone}`} className="rounded-lg border border-line px-3 py-1.5 hover:bg-background">
              Text
            </a>
          </>
        )}
      </div>
    </li>
  );
}
