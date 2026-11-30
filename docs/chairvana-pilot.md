# Chairvana Booking pilot

Use a dedicated test salon, test payment methods, and approved test phone numbers and inboxes. Use fictitious clients for rehearsals. Follow the owner checklist under **Settings → Salon** before sharing a booking link with pilot participants.

## Rehearse the first week

1. Set up the services, hours, deposit rules, cancellation policy, and message channels. Confirm the salon’s booking link works in a signed-out browser.
2. Import a small CSV twice. Check names, contact details, skipped duplicates, and returning-client classification. Re-enter future appointments and existing deposits manually in the calendar.
3. Book a color and style package as a new client. Apply a promo that brings the service total below the normal deposit. Check the guest summary, booking record, payment instructions, and completed receipt. Repeat with a returning client and a starting-at service.
4. Try two bookings for the same slot. Confirm the calendar accepts only one. Check the confirmation after full deposit, the pending state after partial payment, and release of an unpaid hold.
5. Cancel a booking with two eligible waitlisted clients. Check message delivery and have both recipients try the slot. Check opt-out, quiet hours, and that reminders are sent only for current bookings.
6. Run Today on the primary staff tablet. Check formula and stock access while switching roles and salons. Check in a client, start service, and reach checkout from the appointment detail.
7. Repeat the guest flow on iPhone Safari and Android Chrome, including a fresh home-screen install and one existing install. Verify light and dark, landscape, large text, keyboard focus, and returning from a payment page.

## Pilot evidence

Record time to first shared booking link, booking starts and confirmations, where guests stop, deposit or status errors, waitlist fills, and whether staff can retrieve the last formula unassisted. Use counts and appointment identifiers in the issue log. Keep names, payment details, contact information, and formulas in the salon’s authorized systems. Agree on conversion targets after the first baseline.

Public sample booking and staff walkthroughs are available at `/demo`. [Color consultation worksheet](https://chairvana.app/demo/worksheet).

The [landscape crop](../app/public/brand/sample-today.png), [square crop](media/sample-today-square.png), and [workflow recording](media/sample-workflow.webm) show the fictitious salon.

## Respond to a failed booking or payment

The release owner should first verify the appointment, current slot availability, and deposit record in the affected salon. If an external payment may have succeeded, verify it with the configured provider before asking the client to pay again. For a failed message, inspect its status and provider error in the salon’s Messages settings before retrying. Pause pilot enrollment for double bookings, incorrect charges, private data exposure, or missing confirmations. Route support through the published Chairvana contact at hello@chairvana.app.

For an application regression, restore the last verified deployment in the hosting provider and trace the affected booking or payment before reopening the pilot. Check schema compatibility before rollback. The full-deposit migration changes database behavior independently of the application release. Keep the recorded payments and resolve discrepancies with the release owner before reversing any database changes.

## Public rollout

Confirm the pilot owners, outreach scope, support coverage, pricing language, and recovery owner before opening enrollment beyond the pilot. Publish an Intensity Salon case study after permission and real pilot results are available.
