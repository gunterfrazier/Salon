# Chairvana Complete Buildout: implementation status

Tracks the build plan for buildout sections 01–05 (the AI section comes later).
Plan doc: "Chairvana Complete Buildout – Build Plan (Sections 01–05)".

Much of the buildout was already in place before this plan (staffing coverage, scheduling matrix,
time off and hours, kiosk, time clock, catalog variants and markup, front desk, gift cards, reports,
QuickBooks journal export). Each release below fills the gaps.

## Release 0 · Foundations
- **Business entities** (Locations page): the legal business that owns each location's money
  (`legal_entities`, `businesses.legal_entity_id`). Shared across a group of locations.
- **Approvals** (`/app/approvals`, permission `approvals.decide`): one queue for refunds, voids, big
  discounts, time clock fixes, shift overrides and price changes. One open request per thing; nobody
  but an owner approves their own request; decided requests are locked.
- **Activity log** (`/app/activity`): append-only `audit_events`. Records role and access changes,
  catalog price publishes and undos, entity changes and every approval decision.
- **KPI catalog** (`lib/reports/kpis.ts`): one definition per metric (numerator, denominator, date
  basis, better direction, minimum volume, maturity) for Overview, scorecard and reports.
- Tests: `foundations.db.test.ts` checks the one-open-request rule, decision locking, the audit trail
  can't be edited, entity constraints, and that signed-in staff only see their own location's rows.

## Release 1 · Front desk, inbox, kiosk and workforce gaps
- **Inbox** (`/app/inbox`, permission `inbox.use`, on for front desk, managers and owners): client
  texts to the salon number land in a thread (the Twilio webhook routes each text to the salon that
  last texted that client, then the one they last visited). Assign, close/reopen, per-person unread,
  and replies sent through the outbox with delivery status. Clients who replied STOP can't be texted.
  "Message in Inbox" on a client's profile starts a conversation. Email threads and phone calls
  wait on the provider decision.
- **Team chat**: a tab in the Inbox, kept apart from client threads.
- **Locked kiosk tablets** (`/app/devices`, linked from Front desk): lock a tablet to client check-in
  or the staff time clock. The tablet gets its own device key, the staff session on it is signed out,
  it opens `/k`, and only the exit PIN unlocks it. Lost tablets are turned off remotely. Wrong PINs
  pause the tablet (5 tries, then 5 minutes, doubling to an hour).
- **Staff time clock with PINs and breaks**: each person sets a PIN on Account; on the clock tablet
  they clock in, out, and start/end unpaid breaks (break minutes don't count as worked). Punches are
  never refused for staffing limits.
- **Ask to fix** on timesheets: staff without timesheet access request a correction; a manager
  approves it on the Approvals page, which applies it and keeps the original punch in the history.
- **Front desk "needs attention"**: approvals waiting, unread client messages, time off to review.
