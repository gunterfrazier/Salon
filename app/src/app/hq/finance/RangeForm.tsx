/** A plain GET form for a date range (server pages read it from the URL). */
export default function RangeForm({ from, to, children }: { from: string; to: string; children?: React.ReactNode }) {
  const f = "mt-1 block rounded-xl border border-line bg-background px-3 py-2";
  return (
    <form className="flex flex-wrap items-end gap-2 text-sm">
      <label>From<input type="date" name="from" defaultValue={from} className={f} /></label>
      <label>To<input type="date" name="to" defaultValue={to} className={f} /></label>
      <button className="rounded-full border border-line px-4 py-2 font-semibold">Show</button>
      {children}
    </form>
  );
}

export function rangeFrom(sp: { from?: string; to?: string }, today: string) {
  const ok = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
  const first = `${today.slice(0, 7)}-01`;
  const prev = new Date(`${first}T12:00:00Z`); prev.setUTCMonth(prev.getUTCMonth() - 1);
  const lastPrev = new Date(`${first}T12:00:00Z`); lastPrev.setUTCDate(0);
  return { from: ok(sp.from) ? sp.from! : prev.toISOString().slice(0, 10), to: ok(sp.to) ? sp.to! : lastPrev.toISOString().slice(0, 10) };
}
