-- Accounting export: the salon's account names for the QuickBooks journal (services, tips, gift cards…).
alter table businesses add column if not exists accounting jsonb not null default '{}'::jsonb;
