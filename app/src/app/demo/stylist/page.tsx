"use client";

import { useState } from "react";
import TodayView from "@/app/app/today/TodayView";
import type { CalAppointment } from "@/lib/data/calendar-types";
import { buildAgenda } from "@/lib/today/agenda";
import { zonedToUtc } from "@/lib/time/zone";
import { sampleDates, sampleSalon } from "../sample";

const date = sampleDates[0];
const at = (minutes: number) => zonedToUtc(date, minutes, sampleSalon.timezone);
const start = at(630).toISOString();
const end = at(755).toISOString();
const base: CalAppointment = {
  id: "sample", staffId: "frankie", clientId: "sample", clientName: "Jamie Sample", clientPhone: null,
  start, end, status: "confirmed", notes: null, depositRequired: 5000, depositPaid: 5000,
  busy: [{ phase: "active", start, end }],
  services: [
    { id: "color", serviceId: "color", name: "All Over Color", priceType: "starting_at", listPrice: 9000, finalPrice: 8550, discounts: [] },
    { id: "style", serviceId: "style", name: "Style", priceType: "fixed", listPrice: 3000, finalPrice: 2850, discounts: [] },
  ],
};

const stages = ["confirmed", "checked_in", "in_service", "completed"] as const;
const labels = ["Confirmed", "Checked in", "In service", "Completed"];
const buttons = ["Check in", "Start service", "Check out"];

export default function DemoStylistPage() {
  const [step, setStep] = useState(0);
  const appointment = { ...base, status: stages[step] };
  const agenda = buildAgenda({
    timezone: sampleSalon.timezone,
    policy: sampleSalon.policy,
    hours: sampleSalon.hours,
    appointments: [appointment],
    clientStates: { sample: { onTimeVisits: [], priorVisitCount: 2, flags: [], depositOverride: null, outstandingBalance: 0 } },
  }, date, at(615));

  return (
    <>
      <TodayView sample agenda={agenda} today={date} timezone={sampleSalon.timezone} closureLabel={null} preparation={{
        formula: { formula_text: "Wella Koleston Perfect 5/0 + 5/73 (1:1)", developer: "20 vol" },
        stock: { known: true, warnings: [] },
        hasFormulaAccess: true,
        hasStockAccess: true,
      }} />
      <section id="sample-appointment" aria-labelledby="sample-appointment-title" className="mx-auto mb-10 max-w-6xl scroll-mt-4 px-4">
        <div className="rounded-xl border border-line bg-surface p-5">
          <h2 id="sample-appointment-title" className="text-lg font-bold">Jamie’s sample appointment</h2>
          <p role="status" className="mt-2 text-sm text-muted">{labels[step]}{step === 3 && " · Sample checkout complete."}</p>
          {step < buttons.length && (
            <button type="button" onClick={() => setStep(step + 1)} className="mt-3 rounded-lg bg-accent px-4 py-2 font-semibold text-on-accent">{buttons[step]}</button>
          )}
        </div>
      </section>
    </>
  );
}
