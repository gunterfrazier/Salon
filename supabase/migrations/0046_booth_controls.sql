-- Booth renters' calendar controls, and which stylists the salon's policies apply to.
--
-- staff.calendar_sharing (set by a booth renter for themselves):
--   see:    who at the salon sees their appointments: 'team' (anyone who sees everyone's),
--           'desk' (front desk, managers and owners), or 'me' (only them)
--   book:   who can book or change appointments for them, same levels
--   online: whether clients can book them online
-- businesses.policy_scope: per policy, 'both', 'commission' (employees) or 'booth' (booth rent):
--   sick:      sick-day substitutes and discounts
--   ownPrices: stylists' own prices and times
alter table staff add column if not exists calendar_sharing jsonb not null default '{}'::jsonb;
alter table businesses add column if not exists policy_scope jsonb not null default '{}'::jsonb;
