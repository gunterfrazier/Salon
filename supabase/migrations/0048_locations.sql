-- Several locations under one owner: a group links them at the top (switching,
-- side-by-side numbers, a new location starting from an existing one's setup).
-- Each location stays its own salon: calendar, team, clients, hours, settings.
create table if not exists salon_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 80),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table salon_groups enable row level security;
-- Read only through the server (no policies).

alter table businesses add column if not exists group_id uuid references salon_groups(id) on delete set null;
create index if not exists businesses_group on businesses (group_id) where group_id is not null;
