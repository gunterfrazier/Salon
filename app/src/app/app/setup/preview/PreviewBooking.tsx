"use client";

import BookingWizard, { type BookingActions } from "@/app/book/BookingWizard";
import type { ComponentProps } from "react";

type Props = Omit<ComponentProps<typeof BookingWizard>, "demoActions"> & { times: Record<string, string[]> };

/** The guest booking screen with sample openings: nothing is booked, held or sent. */
export default function PreviewBooking({ times, ...props }: Props) {
  const actions: BookingActions = {
    async dayCounts() {
      return Object.fromEntries(Object.entries(times).map(([d, t]) => [d, t.length]));
    },
    async getTimes(_salon, date) {
      return { ok: true, times: times[date] ?? [] };
    },
    async findPublicOpenings() {
      return { ok: true, openings: [] };
    },
    async joinWaitlistOnline() {
      return { ok: true, summary: "Preview only: nobody was added and no messages were sent." };
    },
    async previewPromo() {
      return { ok: false, error: "Promo codes don't apply in the preview." };
    },
    async submitOnlineBooking() {
      return { ok: false, error: "This is a preview, so nothing was booked. Clients finish here once booking is open." };
    },
  };
  return <BookingWizard {...props} demoActions={actions} />;
}
