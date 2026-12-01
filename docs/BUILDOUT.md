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
