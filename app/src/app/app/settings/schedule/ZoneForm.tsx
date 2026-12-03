"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { COMMON_ZONES, allZones } from "@/lib/time/zones";
import { tzAbbrev, zoneLabel } from "@/lib/time/zone";
import { deviceZone } from "@/lib/time/viewer";
import { saveSalonZone } from "./actions";

const field = "w-full rounded-xl border border-line bg-background px-3 py-2.5";

/** The salon's own time zone: the one its weekly hours, days off and reports are set in. */
export default function ZoneForm({ value }: { value: string }) {
  const router = useRouter();
  const [tz, setTz] = useState(value);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const others = useMemo(() => {
    const common = new Set(COMMON_ZONES.map((z) => z.zone));
    return allZones().filter((z) => !common.has(z));
  }, []);
  const known = COMMON_ZONES.some((z) => z.zone === tz) || others.includes(tz);
  const abbr = (z: string) => tzAbbrev(new Date(), z);
  const here = deviceZone();

  return (
    <section className="space-y-3 rounded-2xl border border-line bg-surface p-4" aria-labelledby="zone-title">
      <div>
        <h2 id="zone-title" className="text-lg font-semibold">Salon time zone</h2>
        <p className="mt-1 text-sm text-muted">
          Your weekly hours, holidays and days off are set in this zone, usually where the salon is. Clients always see
          times in their own device’s zone, with the zone shown beside each time.
        </p>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <label className="sr-only" htmlFor="salon-zone">Time zone</label>
        <select id="salon-zone" value={tz} onChange={(e) => { setTz(e.target.value); setMsg(null); }} className={field}>
          {!known && <option value={tz}>{tz}</option>}
          <optgroup label="United States">
            {COMMON_ZONES.map((z) => <option key={z.zone} value={z.zone}>{z.label} ({abbr(z.zone)})</option>)}
          </optgroup>
          <optgroup label="Other zones">
            {others.map((z) => <option key={z} value={z}>{z.replaceAll("_", " ")} ({abbr(z)})</option>)}
          </optgroup>
        </select>
        <button type="button" className="staff-control shrink-0" disabled={pending || tz === value} onClick={() => start(async () => {
          const r = await saveSalonZone(tz);
          setMsg(r.ok ? { ok: true, text: "Saved. Hours now run on " + zoneLabel(tz) + "." } : { ok: false, text: r.error });
          if (r.ok) router.refresh();
        })}>{pending ? "Saving…" : "Save"}</button>
      </div>
      {here && here !== tz && (
        <button type="button" className="text-sm font-semibold underline underline-offset-2" onClick={() => { setTz(here); setMsg(null); }}>
          Use this device’s zone ({here.replaceAll("_", " ")}, {abbr(here)})
        </button>
      )}
      {tz !== value && <p className="text-sm text-muted">Changing the zone keeps your hours as written (9 to 5 stays 9 to 5, now in the new zone). Booked appointments keep their exact time.</p>}
      {msg && <p role="status" className={`text-sm ${msg.ok ? "text-muted" : "text-danger"}`}>{msg.text}</p>}
    </section>
  );
}
