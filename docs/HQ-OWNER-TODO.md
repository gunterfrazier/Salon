# Chairvana HQ — owner follow-up
Updated December 6, 2026. No real customer records or live transactions are required for these tests.

- [ ] Provision a separate Supabase staging project (database, Auth and Storage), with no production credentials or customer records.
- [ ] Configure staging-only app/HQ URLs and secrets. Use payment/carrier test keys and intercepted email/SMS.
- [ ] Confirm staging backups and recovery procedure; enable a required application CI check on main once the workflow is verified.
- [ ] Test warehouse receiving with synthetic POs in staging, including simultaneous receipts, unauthorized role requests and retry behavior; verify inventory and ledger and migration 0095 before release.
- [ ] Review shipping classification, tax and resale certificates with qualified staff before live distribution.
- [ ] Approve catalog package mapping and draft-only SHOWTIME pilot before publication.

Engineering follow-up: Release 5A also needs atomic fulfillment and PO editing, label idempotency and security/tenant review; subsequent 5B–5D and original releases 6–7 must be reconciled with main. A future HQ Testing & Simulation Center must use isolated synthetic data and disable all live integrations.
