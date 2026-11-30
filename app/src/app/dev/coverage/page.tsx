import { notFound } from "next/navigation";
import CoverageRules from "@/app/app/shifts/CoverageRules";
import { dayCoverage, type StaffingRules } from "@/lib/staffing/coverage";
import { addDays } from "@/lib/time/zone";

export default function CoverageFixture() {
  if (process.env.NODE_ENV === "production") notFound();
  const week = "2026-11-30";
  const rules: StaffingRules = {
    templates: [
      { weekdays: [1, 2, 3, 4, 5], start: "09:00", end: "13:00", stylist: 3, front_desk: 1 },
      { weekdays: [1, 2, 3, 4, 5], start: "13:00", end: "17:00", stylist: 5, front_desk: 1 },
      { weekdays: [0, 6], start: "09:00", end: "13:00", stylist: 5, front_desk: 1 },
      { weekdays: [0, 6], start: "13:00", end: "17:00", stylist: 5, front_desk: 0 },
    ],
    overrides: [
      { date: addDays(week, 1), closed: false, blocks: [] },
      { date: addDays(week, 2), closed: false, blocks: [{ start: "09:00", end: "17:00", stylist: 0, front_desk: 0 }] },
    ],
  };
  const coverage = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(week, i);
    return dayCoverage(date, "UTC", rules, i === 3, i === 4 ? [{ staffId: "sample", role: "stylist", start: Date.parse(date + "T09:00:00Z"), end: Date.parse(date + "T17:00:00Z") }] : []);
  });
  return <main className="mx-auto max-w-5xl p-4"><CoverageRules coverage={coverage} rules={rules} manage week={week} location="Juniper & Ash Salon" /></main>;
}
