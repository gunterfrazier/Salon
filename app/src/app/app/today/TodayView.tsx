import Link from "next/link";
import { StaffPageHeader } from "@/components/StaffPageHeader";
import { Icon } from "@/components/TabBar";
import { StatusChip } from "@/components/StatusChip";
import { duration, money } from "@/lib/format";
import { nextActionable, type Agenda } from "@/lib/today/agenda";
import { addDays, formatDay, formatTime, formatTimeRange, toHHMM, wallParts, zoneLabel } from "@/lib/time/zone";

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
  agenda, today, timezone, closureLabel, basePath = "/app/today", preparation, controls, offer, supply = {}, sample = false, stylists = [], viewStaff = null, staffNames = null,
}: {
  agenda: Agenda; today: string; timezone: string; closureLabel: string | null; basePath?: string;
  sample?: boolean;
  controls?: React.ReactNode;
  offer?: { start: Date; minutes: number; service: { name: string; minutes: number } };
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
  const stock = preparation?.stock;
  const stockLabel = stock?.warnings.length ? "Check stock" : stock?.known ? "In stock" : "Unverified";
  const calendarDay = `/app/calendar?date=${date}&view=day${viewStaff ? `&staff=${viewStaff}` : ""}`;
  const calendar = (id: string) => sample ? "#sample-appointment" : `${calendarDay}&appointment=${id}`;
  const label = date === today ? "Today" : date === addDays(today, 1) ? "Tomorrow" : date === addDays(today, -1) ? "Yesterday" : formatDay(date, { weekday: "long" });
  const nav = (d: string, text: string) => (
    <Link href={q(d)} className="staff-control">
      {text}
    </Link>
  );

  // Interleave open gaps with appointments, in time order.
  const rows: ({ kind: "appt"; i: (typeof items)[number] } | { kind: "gap"; g: (typeof gaps)[number] })[] = [
    ...items.map((i) => ({ kind: "appt" as const, i, t: i.appt.start })),
    ...gaps.map((g) => ({ kind: "gap" as const, g, t: g.start.toISOString() })),
  ].sort((a, b) => a.t.localeCompare(b.t));

  return (
    <main className="mx-auto max-w-7xl px-4 pt-6 pb-24 md:px-6 md:pb-8 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="w-full">
          <StaffPageHeader title={label} description={
            `${formatDay(date, { weekday: "long", month: "long", day: "numeric", year: "numeric" })} · ${zoneLabel(tz, new Date(`${date}T18:00:00Z`))}`
          } actions={controls} />
        </div>
        {!sample && <details className="w-full">
          <summary className="w-fit cursor-pointer rounded-lg px-1 py-2 text-sm font-semibold text-muted focus-visible:outline-2">
            Day options{stylists.length > 1 ? ` · ${stylists.find((stylist) => stylist.id === who)?.name ?? "Everyone"}` : ""}
          </summary>
          <div className="staff-filter mt-1 space-y-2">
            <nav aria-label="Day" className="flex flex-wrap gap-2">
              {nav(addDays(date, -1), "‹ Previous")}
              {date !== today && nav(today, "Today")}
              {nav(addDays(date, 1), "Next ›")}
              <Link href={calendarDay} className="staff-control">Open in calendar</Link>
            </nav>
            {stylists.length > 1 && <nav aria-label="Whose day" className="flex flex-wrap gap-2 text-sm">
              {[{ id: "all", name: "Everyone" }, ...stylists].map((s) => (
                <Link key={s.id} href={`${basePath}?date=${date}&staff=${s.id}`} aria-current={who === s.id ? "page" : undefined} className={who === s.id ? "staff-primary" : "staff-control"}>
                  {s.name}
                </Link>
              ))}
            </nav>}
          </div>
        </details>}

      </div>

      <div className="mt-5 grid items-start gap-4 min-[900px]:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)]">
        <section aria-label="Appointment preparation" className="space-y-3">
          {next ? (
            <>
              <Link href={calendar(next.appt.id)} className="block rounded-2xl border border-transparent bg-[#2c182d] p-4 text-[#f5f0e7] hover:border-water focus-visible:outline-2 focus-visible:outline-offset-2 dark:border-[#75546c] dark:bg-[#482737]">
                <h2 className="text-xs font-bold tracking-wide text-water uppercase">{next.when === "now" || ["checked_in", "in_service"].includes(next.appt.status) ? "Current appointment" : "Next appointment"}</h2>
                <div className="mt-3 flex items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-water text-[#2c182d]"><Icon name="calendar" className="size-5" /></span>
                  <div className="min-w-0">
                    <p className="text-xl leading-tight font-bold break-words">{next.appt.clientName}</p>
                    <p>{formatTimeRange(new Date(next.appt.start), new Date(next.appt.end), tz)}</p>
                    <p className="mt-1 break-words">{next.appt.services.map((service) => service.name).join(" + ")}</p>
                    <p className="mt-1 text-sm font-semibold">{STATUS_LABEL[next.appt.status] ?? "Open appointment"} · <span className="underline">Details</span></p>
                  </div>
                  <Icon name="chevron" className="ml-auto size-5 shrink-0 self-center" />
                </div>
              </Link>
              {preparation?.hasFormulaAccess && (
                <PreparationCard icon="formula" title="Last color formula" href={sample ? "#sample-appointment" : `/app/clients/${next.appt.clientId}#color-formulas`}>
                  <p>
                    {preparation.formula
                      ? [preparation.formula.formula_text, preparation.formula.developer].filter(Boolean).join(" · ")
                      : preparation.formula === null ? "No prior formula recorded." : "Formula unavailable."}
                  </p>
                </PreparationCard>
              )}
              {preparation?.hasStockAccess && (
                <PreparationCard icon="inventory" title="Stock check" href={sample ? "#sample-appointment" : "/app/inventory"} status={
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${stock?.warnings.length ? "bg-amber-100 text-amber-950 dark:bg-amber-950 dark:text-amber-100" : stock?.known ? "bg-water text-[#2c182d]" : "bg-background text-muted"}`}>{stockLabel}</span>
                }>
                  {stock?.warnings.map((warning) => <p key={warning}>{warning}</p>)}
                  {!stock?.known && <p>Stock not fully verified.</p>}
                  {stock?.known && !stock.warnings.length && <p>In stock for the last recorded usage.</p>}
                </PreparationCard>
              )}
            </>
          ) : <p className="rounded-xl border border-line bg-surface p-4">No upcoming appointments for this day.</p>}
          {offer && (
            <section className="rounded-xl border border-line bg-surface p-4">
              <h2 className="font-semibold">Offer suggestion</h2>
              <p className="mt-1 text-sm text-muted">{offer.service.name} takes {duration(offer.service.minutes)} and fits the {duration(offer.minutes)} opening at {formatTime(offer.start, tz)}.</p>
              <Link href="/app/marketing" className="inline-block py-2 text-sm underline">Review salon offers</Link>
            </section>
          )}
        </section>
        <section aria-labelledby="agenda-heading" className="min-w-0 rounded-2xl border border-line bg-surface p-4">
          <div className="border-b border-line pb-2.5">
            <h2 id="agenda-heading" className="text-lg font-bold">{date === today ? "Today’s agenda" : "Agenda"}</h2>
            {!agenda.closed && agenda.open && agenda.close && <p className="text-sm text-muted">Open {formatTimeRange(agenda.open, agenda.close, tz)}</p>}
          </div>
          {agenda.closed && (
            <p className="mt-4 rounded-xl border border-line bg-surface p-3 text-sm">
              <strong>Closed{closureLabel ? `: ${closureLabel}` : ""}.</strong> {items.length ? "These appointments were booked anyway." : "Nothing booked."}
            </p>
          )}
          {!items.length && !agenda.closed && <p className="mt-3 text-sm text-muted">Nothing booked yet.</p>}
          <ol className="mt-3 space-y-2">
            {rows.map((r) =>
              r.kind === "gap" ? (
                <li key={`g-${r.g.start.toISOString()}`} className="rounded-lg border border-dashed border-line px-2 py-1.5 text-xs text-muted">
                  Open {formatTimeRange(r.g.start, r.g.end, tz)} · {duration(r.g.minutes)}
                  {!sample && <Link href={`/app/calendar?date=${date}&time=${toHHMM(wallParts(r.g.start, tz).minutes)}${viewStaff ? `&staff=${viewStaff}` : ""}`} className="ml-2 underline">Book this gap</Link>}
                </li>
              ) : (
                <AgendaRow key={r.i.appt.id} item={r.i} tz={tz} calendarHref={calendar(r.i.appt.id)} sample={sample} highlighted={next?.appt.id === r.i.appt.id} supply={supply[r.i.appt.clientId] ?? []} stylist={staffNames?.[r.i.appt.staffId] ?? null} />
              ),
            )}
          </ol>
        </section>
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

    </main>
  );
}

function PreparationCard({ icon, title, href, status, children }: { icon: "formula" | "inventory"; title: string; href: string; status?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Link href={href} className="flex items-start gap-3 rounded-xl border border-line bg-surface p-3 hover:border-muted focus-visible:outline-2 focus-visible:outline-offset-2">
      <Icon name={icon} className="mt-0.5 size-6 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h2 className="font-semibold">{title}</h2>
          {status}
        </div>
        <div className="mt-0.5 space-y-1 break-words text-sm text-muted">{children}</div>
      </div>
      <Icon name="chevron" className="size-5 shrink-0 self-center text-muted" />
    </Link>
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

function AgendaRow({ item, tz, calendarHref, sample, highlighted, supply, stylist }: { item: Agenda["items"][number]; tz: string; calendarHref: string; sample: boolean; highlighted: boolean; supply: readonly string[]; stylist: string | null }) {
  const a = item.appt;
  const start = new Date(a.start);
  const phone = a.clientPhone?.replace(/[^\d+]/g, "");
  return (
    <li className={`rounded-xl border border-s-4 px-2.5 py-2 ${highlighted ? "border-accent border-s-[#858e23] bg-accent/10 dark:border-s-water" : "border-line border-s-transparent bg-background"}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <p className="text-sm font-semibold tabular-nums">
          <time dateTime={a.start}>{formatTime(start, tz)}</time>
          {highlighted && <span className="ml-2 text-xs">{item.when === "now" || ["checked_in", "in_service"].includes(a.status) ? "· Current" : "· Up next"}</span>}
        </p>
        {STATUS_LABEL[a.status] && <p className="text-xs font-semibold text-muted">{STATUS_LABEL[a.status]}</p>}
      </div>
      <p className="mt-0.5 break-words font-semibold">{a.services.map((s) => s.name).join(" + ")}</p>
      <p className="break-words text-sm text-muted">
        {sample ? <span>{a.clientName}</span> : <Link href={`/app/clients/${a.clientId}`} className="font-medium text-foreground underline">{a.clientName}</Link>}
        {stylist && <span> with {stylist.split(" ")[0]}</span>}
        <span> · until <time dateTime={a.end}>{formatTime(new Date(a.end), tz)}</time> · {money(item.total)}</span>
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
      {!sample && <div className="mt-1 flex flex-wrap gap-x-3 text-sm">
        <Link href={calendarHref} className="inline-flex min-h-7 items-center rounded px-1 underline">Details</Link>
        {phone && (
          <>
            <a href={`tel:${phone}`} className="inline-flex min-h-7 items-center rounded px-1 underline">
              Call
            </a>
            <a href={`sms:${phone}`} className="inline-flex min-h-7 items-center rounded px-1 underline">
              Text
            </a>
          </>
        )}
      </div>}
    </li>
  );
}
