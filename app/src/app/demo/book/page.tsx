"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import BookingWizard, { type BookingActions } from "@/app/book/BookingWizard";
import { buildBooking, toBookable } from "@/lib/booking/build";
import { blockRange, searchDays } from "@/lib/booking/search";
import { policyText } from "@/lib/policy/text";
import { formatDay, formatSlot, parseHHMM, weekday, zonedToUtc } from "@/lib/time/zone";
import { NEW_CLIENT_STATE } from "@/lib/ui/standing";
import { sampleDates, sampleSalon, sampleServices, sampleTimes } from "../sample";

const openings = sampleDates.flatMap((date) => sampleTimes.map((time) => ({ date, minutes: parseHHMM(time) })));
const policyLines = policyText(sampleSalon.policy);

const demoActions: BookingActions = {
  async dayCounts() {
    return Object.fromEntries(sampleDates.map((date) => [date, sampleTimes.length]));
  },
  async getTimes(_salon, date) {
    return { ok: true, times: sampleDates.includes(date) ? sampleTimes : [] };
  },
  async findPublicOpenings(_salon, _services, criteria) {
    const dates = searchDays(criteria.start, sampleDates[0], 30);
    const [from, to] = blockRange(criteria.block);
    return {
      ok: true,
      openings: openings.filter(({ date, minutes }) => dates.includes(date) &&
        (!criteria.weekdays.length || criteria.weekdays.includes(weekday(date))) &&
        minutes >= from && minutes < to),
    };
  },
  async joinWaitlistOnline() {
    return { ok: true, summary: "Your sample preference was received. No messages will be sent." };
  },
  async previewPromo() {
    return { ok: false, error: "This sample salon has no active promo codes." };
  },
  async submitOnlineBooking(req) {
    const services = sampleServices.filter((service) => req.serviceIds.includes(service.id)).map(toBookable);
    if (!services.length || !sampleDates.includes(req.date) || !sampleTimes.includes(req.time) || !req.agreed) {
      return { ok: false, error: "Choose a sample service and time, and agree to the demo policy." };
    }
    const minutes = parseHHMM(req.time);
    const result = buildBooking({
      services, start: zonedToUtc(req.date, minutes, sampleSalon.timezone),
      rules: sampleSalon.rules, policy: sampleSalon.policy, client: NEW_CLIENT_STATE,
      now: zonedToUtc(sampleDates[0], 480, sampleSalon.timezone),
    });
    return {
      ok: true,
      when: `${formatDay(req.date, { weekday: "long", month: "short", day: "numeric" })} at ${formatSlot(req.date, minutes, sampleSalon.timezone)}`,
      services: services.map((service) => service.name),
      total: result.priced.total,
      priceMayVary: result.plan.priceMayVary,
      deposit: result.depositCents,
      status: result.depositCents ? "pending" : "booked",
      payWith: [],
    };
  },
};

export default function DemoBookingPage() {
  return <Suspense><DemoBooking /></Suspense>;
}

/** ?layout=photo shows the full-photo phone design. */
function DemoBooking() {
  const layout = useSearchParams().get("layout") === "photo" ? "photo" : "classic";
  return (
    <BookingWizard
      layout={layout}
      salon="juniper-ash-demo"
      business={sampleSalon}
      services={sampleServices}
      dates={sampleDates}
      policyLines={policyLines}
      initialPicked={sampleServices.map((service) => service.id)}
      prefill={{ firstName: "Jamie", lastName: "Sample", phone: "2565550100", email: "jamie@example.com" }}
      stylists={[
        { id: "frankie", name: "Frankie", title: "Colorist", serviceIds: null },
        { id: "drew", name: "Drew", title: "Stylist", serviceIds: null },
      ]}
      coverUrl="/brand/sample-salon.webp"
      demoActions={demoActions}
    />
  );
}
